/**
 * Signing in with Pocket ID (OpenID Connect): the authorization code flow with PKCE,
 * state and nonce. It is optional and only there when compose.yaml names a provider.
 *
 * Exactly one account may sign in: the one whose identifier (`sub`) stands in OIDC_SUBJECT.
 * Whoever runs the server chooses it; signing in never creates or changes an account.
 *
 * The only server Stuiver talks to is the configured issuer: every address the issuer
 * names must have the same origin, and redirects are not followed.
 */
import {
	constants,
	createCipheriv,
	createDecipheriv,
	createHash,
	createPublicKey,
	randomBytes,
	verify,
	type JsonWebKeyInput,
	type KeyObject
} from 'node:crypto';

export type OidcConfig = {
	/** The address of the provider, without a slash at the end. */
	issuer: string;
	clientId: string;
	/** Empty for a public client. */
	clientSecret: string;
	/** The one account that may sign in. Empty until it has been filled in. */
	subject: string;
};

/** How long someone may take to sign in at the provider. */
export const FLOW_LIFETIME_SECONDS = 10 * 60;
// A longer place to return to would not fit in the cookie.
const MAX_NEXT_LENGTH = 1000;
// How far the clocks of the provider and of this server may differ.
const CLOCK_SKEW_SECONDS = 60;
// The ID token was made a moment ago; an old one is not accepted, whatever its expiry says.
const MAX_TOKEN_AGE_SECONDS = 10 * 60;
const TIMEOUT_MS = 10_000;
const MAX_RESPONSE_LENGTH = 1_000_000;

const isLocalHost = (hostname: string) => ['localhost', '127.0.0.1', '[::1]'].includes(hostname);

let warnedAbout: string | undefined;

/** The provider as set in the environment, or nothing: then Pocket ID plays no part. */
export function oidcConfig(env: NodeJS.ProcessEnv = process.env): OidcConfig | undefined {
	const issuer = (env.OIDC_ISSUER ?? '').trim().replace(/\/+$/, '');
	const clientId = (env.OIDC_CLIENT_ID ?? '').trim();
	if (!issuer && !clientId) return undefined;

	const url = URL.canParse(issuer) ? new URL(issuer) : undefined;
	const safe =
		url?.protocol === 'https:' || (url?.protocol === 'http:' && isLocalHost(url.hostname));
	if (!clientId || !safe || url.search || url.hash || url.username || url.password) {
		const problem =
			'Pocket ID is switched off: OIDC_ISSUER (an https address) and OIDC_CLIENT_ID must both be set.';
		if (warnedAbout !== problem) console.warn(problem);
		warnedAbout = problem;
		return undefined;
	}
	return {
		issuer,
		clientId,
		clientSecret: (env.OIDC_CLIENT_SECRET ?? '').trim(),
		subject: (env.OIDC_SUBJECT ?? '').trim()
	};
}

type Provider = {
	issuer: string;
	authorizationEndpoint: string;
	tokenEndpoint: string;
	jwksUri: string;
	/** The provider names itself in the answer to the browser (RFC 9207). */
	namesItself: boolean;
};

async function fetchJson(url: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
	const response = await fetch(url, {
		...init,
		// A redirect could lead to another server.
		redirect: 'error',
		signal: AbortSignal.timeout(TIMEOUT_MS)
	});
	const body = await response.text();
	if (!response.ok) {
		// Only the standard error code: never the whole body, which could repeat a secret.
		let code: unknown;
		try {
			code = JSON.parse(body).error;
		} catch {
			code = undefined;
		}
		const detail = typeof code === 'string' ? ` (${JSON.stringify(code.slice(0, 80))})` : '';
		throw new Error(`${url} answered ${response.status}${detail}.`);
	}
	if (body.length > MAX_RESPONSE_LENGTH) throw new Error(`${url} sent far too much.`);
	const value: unknown = JSON.parse(body);
	if (!isObject(value)) throw new Error(`${url} did not send a JSON object.`);
	return value;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

async function discover(config: OidcConfig): Promise<Provider> {
	const metadata = await fetchJson(`${config.issuer}/.well-known/openid-configuration`);
	const issuer = metadata.issuer;
	if (typeof issuer !== 'string' || issuer.replace(/\/+$/, '') !== config.issuer) {
		throw new Error(
			`The provider calls itself ${JSON.stringify(issuer)}, not ${config.issuer}. Set OIDC_ISSUER to exactly that address.`
		);
	}
	const origin = new URL(config.issuer).origin;
	const endpoint = (name: string): string => {
		const value = metadata[name];
		if (typeof value !== 'string' || !URL.canParse(value) || new URL(value).origin !== origin) {
			throw new Error(`The provider's ${name} is not an address on ${origin}.`);
		}
		return value;
	};
	return {
		issuer,
		authorizationEndpoint: endpoint('authorization_endpoint'),
		tokenEndpoint: endpoint('token_endpoint'),
		jwksUri: endpoint('jwks_uri'),
		namesItself: metadata.authorization_response_iss_parameter_supported === true
	};
}

/** What has to be remembered between the start of a sign-in and the provider's answer. */
type Flow = {
	state: string;
	redirectUri: string;
	nonce: string;
	verifier: string;
	next: string;
	expiresAt: number;
};

// An unfinished sign-in is not stored here but in the cookie of the browser that started it,
// encrypted with a key that only this running server has. So however many sign-ins others
// start, they cannot push this one out.
const key = randomBytes(32);

function seal(flow: Flow): string {
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', key, iv);
	const sealed = Buffer.concat([cipher.update(JSON.stringify(flow)), cipher.final()]);
	return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString('base64url');
}

/** Nothing when the value was not made by this server, or was changed. */
function unseal(value: string): Flow | undefined {
	try {
		const data = Buffer.from(value, 'base64url');
		const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12), {
			authTagLength: 16
		});
		decipher.setAuthTag(data.subarray(12, 28));
		const text = Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]);
		return JSON.parse(text.toString('utf8')) as Flow;
	} catch {
		return undefined;
	}
}

/**
 * Sign-ins that succeeded, until they would have expired: each works once. Only someone
 * the provider let in gets on this list.
 */
const used = new Map<string, number>();

const random = () => randomBytes(32).toString('base64url');

/**
 * Starts a sign-in. The browser is sent to `url` and keeps `cookie`, so that only the
 * browser that started can finish.
 */
export async function beginSignIn(
	config: OidcConfig,
	redirectUri: string,
	next: string,
	now: number
): Promise<{ cookie: string; url: URL }> {
	const provider = await discover(config);
	const state = random();
	const nonce = random();
	const verifier = random();

	const cookie = seal({
		state,
		redirectUri,
		nonce,
		verifier,
		next: next.length > MAX_NEXT_LENGTH ? '/' : next,
		expiresAt: now + FLOW_LIFETIME_SECONDS
	});

	const url = new URL(provider.authorizationEndpoint);
	const parameters = {
		response_type: 'code',
		client_id: config.clientId,
		redirect_uri: redirectUri,
		// "profile" only for the user name in the log when an account is refused.
		scope: 'openid profile',
		state,
		nonce,
		code_challenge: createHash('sha256').update(verifier).digest('base64url'),
		code_challenge_method: 'S256'
	};
	for (const [name, value] of Object.entries(parameters)) url.searchParams.set(name, value);
	return { cookie, url };
}

/** Why a sign-in did not succeed, in the terms the login screen explains. */
export type SignInProblem = 'refused' | 'failed';
export type SignInResult = { ok: true; next: string } | { ok: false; problem: SignInProblem };

/**
 * Handles the provider's answer. `answer` is the query of the callback address and
 * `cookie` what this browser kept when it started. Each sign-in can succeed once.
 */
export async function finishSignIn(
	config: OidcConfig,
	answer: URLSearchParams,
	cookie: string | undefined,
	now: number
): Promise<SignInResult> {
	const failed = (reason: string): SignInResult => {
		console.warn(`Signing in with Pocket ID failed: ${reason}`);
		return { ok: false, problem: 'failed' };
	};

	const flow = cookie ? unseal(cookie) : undefined;
	if (!flow || answer.get('state') !== flow.state) {
		return failed('the answer does not belong to a sign-in started by this browser.');
	}
	for (const [state, expiresAt] of used) if (expiresAt <= now) used.delete(state);
	if (flow.expiresAt <= now || used.has(flow.state)) {
		return failed('the sign-in took too long or was used before.');
	}

	let provider: Provider;
	try {
		provider = await discover(config);
	} catch (error) {
		return failed(error instanceof Error ? error.message : String(error));
	}
	const answeredBy = answer.get('iss');
	if (answeredBy === null ? provider.namesItself : answeredBy !== provider.issuer) {
		return failed('the answer does not come from the configured provider.');
	}
	const code = answer.get('code');
	if (answer.has('error') || !code) {
		return failed(`the provider said ${JSON.stringify(answer.get('error')?.slice(0, 80))}.`);
	}

	let claims: Claims;
	try {
		const headers: Record<string, string> = {
			Accept: 'application/json',
			'Content-Type': 'application/x-www-form-urlencoded'
		};
		const body = new URLSearchParams({
			grant_type: 'authorization_code',
			code,
			redirect_uri: flow.redirectUri,
			code_verifier: flow.verifier
		});
		if (config.clientSecret) {
			const pair = [config.clientId, config.clientSecret].map(encodeURIComponent).join(':');
			headers.Authorization = `Basic ${Buffer.from(pair).toString('base64')}`;
		} else {
			body.set('client_id', config.clientId);
		}
		const tokens = await fetchJson(provider.tokenEndpoint, {
			method: 'POST',
			headers,
			body: body.toString()
		});
		if (typeof tokens.id_token !== 'string') throw new Error('No ID token was sent.');

		const jwks = await fetchJson(provider.jwksUri);
		claims = verifyIdToken(tokens.id_token, {
			keys: Array.isArray(jwks.keys) ? jwks.keys : [],
			issuer: provider.issuer,
			clientId: config.clientId,
			nonce: flow.nonce,
			now
		});
	} catch (error) {
		return failed(error instanceof Error ? error.message : String(error));
	}

	if (!config.subject || claims.sub !== config.subject) {
		const username = typeof claims.preferred_username === 'string' ? claims.preferred_username : '';
		console.warn(
			`Pocket ID account ${JSON.stringify(username)} with identifier ${JSON.stringify(claims.sub)} was refused. ` +
				'If this is your own account, set OIDC_SUBJECT to that identifier and start Stuiver again.'
		);
		return { ok: false, problem: 'refused' };
	}
	// Looked at again: the same answer may have arrived twice at once.
	if (used.has(flow.state)) return failed('the sign-in was used before.');
	used.set(flow.state, flow.expiresAt);
	return { ok: true, next: flow.next };
}

// The signing algorithms Pocket ID offers that Node can check. All use a key pair: "none"
// and the shared-secret algorithms are never accepted.
const ALGORITHMS = {
	RS256: { kty: 'RSA', hash: 'sha256' },
	PS256: { kty: 'RSA', hash: 'sha256' },
	ES256: { kty: 'EC', hash: 'sha256', crv: 'P-256' },
	ES384: { kty: 'EC', hash: 'sha384', crv: 'P-384' }
} as const;

export type Claims = Record<string, unknown> & { sub: string };

type Expected = {
	keys: unknown[];
	issuer: string;
	clientId: string;
	nonce: string;
	now: number;
};

/** Checks the signature and the claims of an ID token. Throws when anything is off. */
export function verifyIdToken(token: string, expected: Expected): Claims {
	const reject = (reason: string): never => {
		throw new Error(`The ID token was rejected: ${reason}.`);
	};
	const parts = token.split('.');
	if (parts.length !== 3) reject('it is not a signed token');
	const [head, payload, signature] = parts as [string, string, string];
	const decode = (part: string): Record<string, unknown> => {
		const value: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
		return isObject(value) ? value : reject('it cannot be read');
	};

	const header = decode(head);
	const name = header.alg;
	if (typeof name !== 'string' || !Object.hasOwn(ALGORITHMS, name)) {
		reject('its signing algorithm is not accepted');
	}
	const algorithm = ALGORITHMS[name as keyof typeof ALGORITHMS];
	if (header.crit !== undefined) reject('it asks for an unknown extension');

	// Only keys the provider published count; a key inside the token itself is ignored.
	const candidates = expected.keys.filter(
		(key): key is Record<string, unknown> =>
			isObject(key) &&
			key.kty === algorithm.kty &&
			(!('crv' in algorithm) || key.crv === algorithm.crv) &&
			(key.use === undefined || key.use === 'sig') &&
			(key.alg === undefined || key.alg === name) &&
			(header.kid === undefined || key.kid === header.kid)
	);
	if (candidates.length !== 1) reject('the provider has no single key that belongs to it');
	const key: KeyObject = createPublicKey({
		key: candidates[0] as JsonWebKeyInput['key'],
		format: 'jwk'
	});
	if (algorithm.kty === 'RSA' && (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
		reject('its key is too short');
	}
	const signed = verify(
		algorithm.hash,
		Buffer.from(`${head}.${payload}`),
		{
			key,
			dsaEncoding: 'ieee-p1363',
			...(name === 'PS256' && {
				padding: constants.RSA_PKCS1_PSS_PADDING,
				saltLength: constants.RSA_PSS_SALTLEN_DIGEST
			})
		},
		Buffer.from(signature, 'base64url')
	);
	if (!signed) reject('the signature is wrong');

	const claims = decode(payload);
	const { iss, aud, azp, exp, iat, nbf, nonce, sub } = claims;
	const audiences = Array.isArray(aud) ? aud : [aud];
	if (iss !== expected.issuer) reject('it comes from another issuer');
	if (audiences.length !== 1 || audiences[0] !== expected.clientId) {
		reject('it is meant for another application');
	}
	if (azp !== undefined && azp !== expected.clientId) reject('another application asked for it');
	if (typeof exp !== 'number' || exp <= expected.now - CLOCK_SKEW_SECONDS) reject('it has expired');
	if (
		typeof iat !== 'number' ||
		iat > expected.now + CLOCK_SKEW_SECONDS ||
		iat < expected.now - MAX_TOKEN_AGE_SECONDS
	) {
		reject('it was not made just now (check the clock of both servers)');
	}
	if (nbf !== undefined && (typeof nbf !== 'number' || nbf > expected.now + CLOCK_SKEW_SECONDS)) {
		reject('it is not valid yet');
	}
	if (nonce !== expected.nonce) reject('it belongs to another sign-in');
	if (typeof sub !== 'string' || sub === '') reject('it names nobody');
	return claims as Claims;
}
