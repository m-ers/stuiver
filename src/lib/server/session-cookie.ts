import { redirect, type Cookies } from '@sveltejs/kit';
import { getDb } from './db.ts';
import { diskProblem } from './disk.ts';
import {
	createSession,
	deleteSession,
	SESSION_COOKIE,
	SESSION_LIFETIME_SECONDS
} from './sessions.ts';

/** Signs this browser in. When the disk takes no session, the login screen says why. */
export function startSession(cookies: Cookies, url: URL): void {
	let token: string;
	try {
		token = createSession(getDb(), Math.floor(Date.now() / 1000));
	} catch (error) {
		const problem = diskProblem(error);
		if (!problem) throw error;
		console.error('Stuiver could not store that someone signed in.', error);
		redirect(303, `/login?disk=${problem}`);
	}
	setSessionCookie(cookies, url, token);
}

/** Hands the browser the cookie, to keep for as long as the session lasts. */
export function setSessionCookie(cookies: Cookies, url: URL, token: string): void {
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		// On a home network Stuiver is often opened over plain http, where a
		// "secure" cookie would silently never arrive. Over https it is always secure.
		secure: url.protocol === 'https:',
		maxAge: SESSION_LIFETIME_SECONDS
	});
}

/** Signs this browser out. */
export function endSession(cookies: Cookies): void {
	const token = cookies.get(SESSION_COOKIE);
	if (token) deleteSession(getDb(), token);
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

/** Only paths inside Stuiver are accepted as a place to return to after signing in. */
export function safeReturnPath(value: string | null): string {
	// Browsers drop tabs and line breaks from an address, so "/<tab>/site" would leave Stuiver.
	if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f]/.test(value))
		return '/';
	// The address goes into a header, which holds plain characters only.
	return value.toWellFormed().replace(/[^\u0020-\u007e]+/g, encodeURIComponent);
}
