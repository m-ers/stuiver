import { createHmac, generateKeyPairSync } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { signToken, startFakeIssuer } from '../../../tests/fake-issuer.ts';
import {
	beginSignIn,
	finishSignIn,
	FLOW_LIFETIME_SECONDS,
	oidcConfig,
	verifyIdToken,
	type OidcConfig
} from './oidc.ts';
import { safeReturnPath } from './session-cookie.ts';

const redirectUri = 'http://stuiver.test/auth/pocket-id/callback';
const now = () => Math.floor(Date.now() / 1000);
const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {});

let issuer: Awaited<ReturnType<typeof startFakeIssuer>>;
let config: OidcConfig;

beforeAll(async () => {
	issuer = await startFakeIssuer({});
});
afterAll(() => issuer.close());
beforeEach(() => {
	issuer.claims = (claims) => claims;
	issuer.metadata = (metadata) => metadata;
	issuer.token = undefined;
	issuer.subject = 'owner-sub';
	issuer.requests.length = 0;
	warnings.mockClear();
	config = {
		issuer: issuer.url,
		clientId: issuer.clientId,
		clientSecret: issuer.secret,
		subject: 'owner-sub'
	};
});

/** Starts a sign-in and lets the provider answer it. */
async function answered(next = '/') {
	const { cookie, url } = await beginSignIn(config, redirectUri, next, now());
	return { cookie, url, answer: issuer.authorize(url).searchParams };
}

async function signIn() {
	const { cookie, answer } = await answered();
	return finishSignIn(config, answer, cookie, now());
}

const logged = () => warnings.mock.calls.flat().join('\n');

describe('configuration', () => {
	const env = { OIDC_ISSUER: 'https://id.example.ts.net/', OIDC_CLIENT_ID: 'abc' };

	it('is absent when nothing is set', () => {
		expect(oidcConfig({})).toBeUndefined();
		expect(oidcConfig({ OIDC_ISSUER: '', OIDC_CLIENT_ID: '' })).toBeUndefined();
		expect(warnings).not.toHaveBeenCalled();
	});

	it('reads the values', () => {
		expect(oidcConfig(env)).toEqual({
			issuer: 'https://id.example.ts.net',
			clientId: 'abc',
			clientSecret: '',
			subject: ''
		});
	});

	it('refuses half a configuration and plain http to another machine', () => {
		for (const wrong of [
			{ OIDC_ISSUER: env.OIDC_ISSUER },
			{ OIDC_CLIENT_ID: 'abc' },
			{ ...env, OIDC_ISSUER: 'http://id.example.ts.net' },
			{ ...env, OIDC_ISSUER: 'id.example.ts.net' },
			{ ...env, OIDC_ISSUER: 'https://user:pass@id.example.ts.net' }
		]) {
			expect(oidcConfig(wrong), JSON.stringify(wrong)).toBeUndefined();
		}
	});
});

describe('signing in', () => {
	it('asks with PKCE, state and nonce, each time different', async () => {
		const first = await answered();
		const second = await answered();
		for (const { url, cookie } of [first, second]) {
			expect(url.origin).toBe(issuer.url);
			expect(url.searchParams.get('code_challenge_method')).toBe('S256');
			expect(url.searchParams.get('code_challenge')).toHaveLength(43);
			expect(url.searchParams.get('state')).toHaveLength(43);
			// The cookie is encrypted: nothing in it can be read in the browser.
			const readable = Buffer.from(cookie, 'base64url').toString('latin1');
			expect(readable).not.toContain(url.searchParams.get('nonce')!);
			expect(url.searchParams.get('redirect_uri')).toBe(redirectUri);
			expect(url.href).not.toContain(issuer.secret);
		}
		for (const name of ['state', 'nonce', 'code_challenge']) {
			expect(first.url.searchParams.get(name)).not.toBe(second.url.searchParams.get(name));
		}
	});

	it('lets the one account in and returns to where it was going', async () => {
		const { cookie, answer } = await answered('/invoices');
		expect(await finishSignIn(config, answer, cookie, now())).toEqual({
			ok: true,
			next: '/invoices'
		});
	});

	it('refuses every other account and logs its identifier', async () => {
		issuer.subject = 'somebody-else';
		expect(await signIn()).toEqual({ ok: false, problem: 'refused' });
		expect(logged()).toContain('"somebody-else"');
	});

	it('refuses everyone while no account has been named', async () => {
		config.subject = '';
		expect(await signIn()).toEqual({ ok: false, problem: 'refused' });
		expect(logged()).toContain('OIDC_SUBJECT');
	});

	it('works for a public client, without a secret', async () => {
		const open = await startFakeIssuer({ secret: '' });
		config = { ...config, issuer: open.url, clientSecret: '' };
		const { cookie, url } = await beginSignIn(config, redirectUri, '/', now());
		const answer = open.authorize(url).searchParams;
		expect((await finishSignIn(config, answer, cookie, now())).ok).toBe(true);
		await open.close();
	});

	it('fails with a wrong client secret, without logging it', async () => {
		config.clientSecret = 'verkeerd';
		expect(await signIn()).toEqual({ ok: false, problem: 'failed' });
		expect(logged()).not.toContain('verkeerd');
	});

	it('finishes only in the browser that started, and only once', async () => {
		const failed = { ok: false, problem: 'failed' };
		const one = await answered();
		expect(await finishSignIn(config, one.answer, undefined, now())).toEqual(failed);
		expect(await finishSignIn(config, one.answer, 'another', now())).toEqual(failed);
		// Another browser's cookie, and one that was changed.
		const other = await answered();
		expect(await finishSignIn(config, one.answer, other.cookie, now())).toEqual(failed);
		const changed = Buffer.from(one.cookie, 'base64url');
		changed[changed.length - 1]! ^= 1;
		expect(await finishSignIn(config, one.answer, changed.toString('base64url'), now())).toEqual(
			failed
		);
		expect(issuer.requests).not.toContain('/api/oidc/token');
		expect((await finishSignIn(config, one.answer, one.cookie, now())).ok).toBe(true);
		expect(await finishSignIn(config, one.answer, one.cookie, now())).toEqual(failed);
	});

	it('is not pushed out by the sign-ins that others start', async () => {
		const mine = await answered('/costs');
		for (let i = 0; i < 300; i++) await beginSignIn(config, redirectUri, '/', now());
		expect(await finishSignIn(config, mine.answer, mine.cookie, now())).toEqual({
			ok: true,
			next: '/costs'
		});
	});

	it('keeps the cookie small however long the place to return to is', async () => {
		const { cookie, answer } = await answered(`/${'a'.repeat(5000)}`);
		expect(cookie.length).toBeLessThan(2000);
		expect(await finishSignIn(config, answer, cookie, now())).toEqual({ ok: true, next: '/' });
	});

	it('forgets a sign-in that takes too long', async () => {
		const { cookie, answer } = await answered();
		const later = now() + FLOW_LIFETIME_SECONDS;
		expect((await finishSignIn(config, answer, cookie, later)).ok).toBe(false);
	});

	it('refuses a code that belongs to another sign-in (PKCE)', async () => {
		const mine = await answered();
		const theirs = await answered();
		mine.answer.set('code', theirs.answer.get('code')!);
		expect((await finishSignIn(config, mine.answer, mine.cookie, now())).ok).toBe(false);
	});

	it('refuses an answer from another provider, and an error', async () => {
		for (const change of [
			(answer: URLSearchParams) => answer.set('iss', 'https://evil.example'),
			(answer: URLSearchParams) => answer.delete('iss'),
			(answer: URLSearchParams) => answer.set('error', 'access_denied')
		]) {
			const { cookie, answer } = await answered();
			change(answer);
			expect((await finishSignIn(config, answer, cookie, now())).ok).toBe(false);
		}
		expect(issuer.requests).not.toContain('/api/oidc/token');
	});

	it('talks to the configured issuer only', async () => {
		for (const name of ['authorization_endpoint', 'token_endpoint', 'jwks_uri']) {
			issuer.metadata = (metadata) => ({ ...metadata, [name]: 'https://evil.example/x' });
			await expect(beginSignIn(config, redirectUri, '/', now())).rejects.toThrow(name);
		}
		issuer.metadata = (metadata) => ({ ...metadata, issuer: 'https://evil.example' });
		await expect(beginSignIn(config, redirectUri, '/', now())).rejects.toThrow('OIDC_ISSUER');
	});

	it('refuses a forged or expired token from the provider', async () => {
		issuer.claims = (claims) => ({ ...claims, exp: now() - 120 });
		expect((await signIn()).ok).toBe(false);
		expect(logged()).toContain('expired');

		issuer.claims = (claims) => claims;
		const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
		issuer.token = (claims) => signToken({ alg: 'RS256', kid: 'key-1' }, claims, other);
		expect((await signIn()).ok).toBe(false);
		expect(logged()).toContain('signature');
	});
});

describe('the ID token', () => {
	const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
	const jwk = { ...rsa.publicKey.export({ format: 'jwk' }), kid: 'k', use: 'sig' };
	const moment = 1_800_000_000;
	const good = {
		iss: 'https://id.example',
		aud: 'stuiver',
		sub: 'owner',
		nonce: 'n',
		iat: moment,
		exp: moment + 300
	};
	const expected = {
		keys: [jwk],
		issuer: good.iss,
		clientId: 'stuiver',
		nonce: 'n',
		now: moment
	};
	const header = { alg: 'RS256', kid: 'k' };
	const token = (claims: object = {}, head: object = header) =>
		signToken({ ...head }, { ...good, ...claims }, rsa.privateKey);

	it('is accepted when everything is right', () => {
		expect(verifyIdToken(token(), expected).sub).toBe('owner');
		expect(verifyIdToken(token({ aud: ['stuiver'], azp: 'stuiver' }), expected).sub).toBe('owner');
		expect(verifyIdToken(token({}, { alg: 'PS256', kid: 'k' }), expected).sub).toBe('owner');
	});

	it('may be signed with an elliptic curve', () => {
		for (const [alg, namedCurve] of [
			['ES256', 'prime256v1'],
			['ES384', 'secp384r1']
		]) {
			const pair = generateKeyPairSync('ec', { namedCurve: namedCurve! });
			const keys = [{ ...pair.publicKey.export({ format: 'jwk' }), kid: 'e' }];
			const signed = signToken({ alg, kid: 'e' }, good, pair.privateKey);
			expect(verifyIdToken(signed, { ...expected, keys }).sub).toBe('owner');
		}
	});

	it.each([
		['another issuer', { iss: 'https://evil.example' }],
		['another application', { aud: 'other' }],
		['a second audience', { aud: ['stuiver', 'other'] }],
		['another authorized party', { azp: 'other' }],
		['expired', { exp: moment - 61 }],
		['no expiry', { exp: undefined }],
		['made long ago', { iat: moment - 601 }],
		['made in the future', { iat: moment + 61 }],
		['not valid yet', { nbf: moment + 61 }],
		['another nonce', { nonce: 'other' }],
		['no nonce', { nonce: undefined }],
		['nobody', { sub: '' }]
	])('is refused: %s', (_name, claims) => {
		expect(() => verifyIdToken(token(claims), expected)).toThrow('rejected');
	});

	const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

	it('is refused without a signature or with a shared-secret one', () => {
		const none = `${encode({ alg: 'none' })}.${encode(good)}.`;
		expect(() => verifyIdToken(none, expected)).toThrow('algorithm');
		// The classic forgery: the public key used as the secret of an HMAC.
		const data = `${encode({ alg: 'HS256', kid: 'k' })}.${encode(good)}`;
		const pem = rsa.publicKey.export({ format: 'pem', type: 'spki' });
		const mac = createHmac('sha256', pem).update(data).digest('base64url');
		expect(() => verifyIdToken(`${data}.${mac}`, expected)).toThrow('algorithm');
		for (const alg of ['constructor', '__proto__']) {
			const odd = `${encode({ alg })}.${encode(good)}.x`;
			expect(() => verifyIdToken(odd, expected)).toThrow('algorithm');
		}
	});

	it('is refused when changed after signing', () => {
		const [head, , signature] = token().split('.');
		const changed = `${head}.${encode({ ...good, sub: 'intruder' })}.${signature}`;
		expect(() => verifyIdToken(changed, expected)).toThrow('signature');
	});

	it('is refused when signed with a key the provider did not publish', () => {
		const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
		const own = other.publicKey.export({ format: 'jwk' });
		// Even with that key inside the token itself.
		const forged = signToken({ ...header, jwk: own }, good, other.privateKey);
		expect(() => verifyIdToken(forged, expected)).toThrow('signature');
		const unknown = signToken({ alg: 'RS256', kid: 'x' }, good, other.privateKey);
		expect(() => verifyIdToken(unknown, expected)).toThrow('key');
	});

	it('is refused with a key that is too short', () => {
		const weak = generateKeyPairSync('rsa', { modulusLength: 1024 });
		const keys = [{ ...weak.publicKey.export({ format: 'jwk' }), kid: 'k' }];
		const signed = signToken(header, good, weak.privateKey);
		expect(() => verifyIdToken(signed, { ...expected, keys })).toThrow('short');
	});
});

describe('the place to return to', () => {
	it('stays inside Stuiver', () => {
		expect(safeReturnPath('/invoices?year=2026')).toBe('/invoices?year=2026');
		for (const outside of ['//evil.example', '/\t/evil.example', '/\n/evil.example', '/\\evil']) {
			expect(safeReturnPath(outside)).toBe('/');
		}
	});

	it('is written with characters that fit in a header', () => {
		expect(safeReturnPath('/€')).toBe('/%E2%82%AC');
		expect(safeReturnPath('/clients?q=é 😀&x=%20')).toBe('/clients?q=%C3%A9 %F0%9F%98%80&x=%20');
		expect(safeReturnPath('/\ud800')).toBe('/%EF%BF%BD');
	});
});
