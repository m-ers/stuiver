import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { Texts } from '../i18n/index.ts';

// scrypt with the parameters OWASP lists for password storage (N=2^15, r=8, p=3).
// The parameters are stored with each hash, so they can be raised later.
const N = 2 ** 15;
const R = 8;
const P = 3;
const KEY_LENGTH = 32;
const MAX_MEMORY = 128 * 1024 * 1024;

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 200;

function derive(password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, options, (error, key) =>
			error ? reject(error) : resolve(key)
		);
	});
}

export async function hashPassword(password: string): Promise<string> {
	const salt = randomBytes(16);
	const key = await derive(password, salt, { N, r: R, p: P, maxmem: MAX_MEMORY });
	return ['scrypt', N, R, P, salt.toString('base64url'), key.toString('base64url')].join(':');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
	const [scheme, n, r, p, salt, key] = stored.split(':');
	if (scheme !== 'scrypt' || !n || !r || !p || !salt || !key) return false;
	const expected = Buffer.from(key, 'base64url');
	if (expected.length !== KEY_LENGTH) return false;
	try {
		const actual = await derive(password, Buffer.from(salt, 'base64url'), {
			N: Number(n),
			r: Number(r),
			p: Number(p),
			maxmem: MAX_MEMORY
		});
		return timingSafeEqual(actual, expected);
	} catch {
		return false;
	}
}

/** Returns a message when the password cannot be used, otherwise nothing. */
export function passwordProblem(password: string, t: Texts): string | undefined {
	if (password.length < MIN_PASSWORD_LENGTH) return t.password.tooShort(MIN_PASSWORD_LENGTH);
	if (password.length > MAX_PASSWORD_LENGTH) return t.password.tooLong(MAX_PASSWORD_LENGTH);
	return undefined;
}
