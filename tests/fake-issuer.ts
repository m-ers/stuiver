/**
 * A small OpenID Connect provider for the tests, in the manner of Pocket ID. It signs
 * someone in at once, without a screen, and can be told to misbehave.
 */
import {
	constants,
	createHash,
	generateKeyPairSync,
	randomBytes,
	sign,
	type KeyObject
} from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

export function signToken(
	header: Record<string, unknown>,
	claims: Record<string, unknown>,
	key: KeyObject
): string {
	const data = `${encode(header)}.${encode(claims)}`;
	const name = String(header.alg);
	const signature = sign(name === 'ES384' ? 'sha384' : 'sha256', Buffer.from(data), {
		key,
		dsaEncoding: 'ieee-p1363',
		...(name === 'PS256' && {
			padding: constants.RSA_PKCS1_PSS_PADDING,
			saltLength: constants.RSA_PSS_SALTLEN_DIGEST
		})
	});
	return `${data}.${signature.toString('base64url')}`;
}

type Grant = { nonce: string; challenge: string; redirectUri: string };

export async function startFakeIssuer({ port = 0, clientId = 'stuiver', secret = 'geheim: +/' }) {
	const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
	const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'key-1', use: 'sig', alg: 'RS256' };
	const grants = new Map<string, Grant>();

	const fake = {
		url: '',
		clientId,
		secret,
		/** Who signs in. */
		subject: 'owner-sub',
		/** The paths that were asked for. */
		requests: [] as string[],
		/** Changes what goes into the ID token or the discovery document. */
		claims: (claims: Record<string, unknown>) => claims,
		metadata: (metadata: Record<string, unknown>) => metadata,
		/** Replaces the ID token as a whole. */
		token: undefined as ((claims: Record<string, unknown>) => string) | undefined,
		/** What a browser is sent back with after visiting the authorization address. */
		authorize(url: URL): URL {
			const code = randomBytes(16).toString('base64url');
			const get = (name: string) => url.searchParams.get(name) ?? '';
			if (get('code_challenge_method') !== 'S256' || !get('code_challenge')) {
				throw new Error('PKCE with S256 is required.');
			}
			if (get('response_type') !== 'code' || get('client_id') !== clientId) {
				throw new Error('Wrong authorization request.');
			}
			grants.set(code, {
				nonce: get('nonce'),
				challenge: get('code_challenge'),
				redirectUri: get('redirect_uri')
			});
			const back = new URL(get('redirect_uri'));
			back.searchParams.set('code', code);
			back.searchParams.set('state', get('state'));
			back.searchParams.set('iss', fake.url);
			return back;
		},
		close: () => new Promise<void>((done) => server.close(() => done()))
	};

	async function token(request: IncomingMessage, response: ServerResponse) {
		let text = '';
		for await (const chunk of request) text += chunk;
		const form = new URLSearchParams(text);
		const basic = Buffer.from(
			(request.headers.authorization ?? '').replace(/^Basic /, ''),
			'base64'
		).toString();
		const [id, password] = basic.split(':').map((part) => decodeURIComponent(part));
		const known = secret
			? id === clientId && password === secret
			: form.get('client_id') === clientId && !request.headers.authorization;
		const grant = grants.get(form.get('code') ?? '');
		grants.delete(form.get('code') ?? '');
		const challenge = createHash('sha256')
			.update(form.get('code_verifier') ?? '')
			.digest('base64url');
		if (
			!known ||
			!grant ||
			form.get('grant_type') !== 'authorization_code' ||
			form.get('redirect_uri') !== grant.redirectUri ||
			challenge !== grant.challenge
		) {
			return send(response, 400, { error: 'invalid_grant' });
		}
		const now = Math.floor(Date.now() / 1000);
		const claims = fake.claims({
			iss: fake.url,
			aud: [clientId],
			sub: fake.subject,
			preferred_username: 'sam',
			nonce: grant.nonce,
			iat: now,
			exp: now + 3600,
			type: 'id-token'
		});
		const idToken =
			fake.token?.(claims) ?? signToken({ alg: 'RS256', kid: 'key-1' }, claims, privateKey);
		send(response, 200, { access_token: 'unused', token_type: 'bearer', id_token: idToken });
	}

	function send(response: ServerResponse, status: number, body: unknown) {
		response.writeHead(status, { 'Content-Type': 'application/json' });
		response.end(JSON.stringify(body));
	}

	const server = createServer((request, response) => {
		const url = new URL(request.url ?? '/', fake.url);
		fake.requests.push(url.pathname);
		if (url.pathname === '/.well-known/openid-configuration') {
			send(
				response,
				200,
				fake.metadata({
					issuer: fake.url,
					authorization_endpoint: `${fake.url}/authorize`,
					token_endpoint: `${fake.url}/api/oidc/token`,
					jwks_uri: `${fake.url}/.well-known/jwks.json`,
					authorization_response_iss_parameter_supported: true
				})
			);
		} else if (url.pathname === '/.well-known/jwks.json') {
			send(response, 200, { keys: [jwk] });
		} else if (url.pathname === '/authorize') {
			response.writeHead(302, { Location: fake.authorize(url).href });
			response.end();
		} else if (url.pathname === '/api/oidc/token' && request.method === 'POST') {
			void token(request, response);
		} else {
			send(response, 404, { error: 'not_found' });
		}
	});
	await new Promise<void>((done) => server.listen(port, '127.0.0.1', done));
	fake.url = `http://localhost:${(server.address() as AddressInfo).port}`;
	return Object.assign(fake, { publicKey, privateKey });
}
