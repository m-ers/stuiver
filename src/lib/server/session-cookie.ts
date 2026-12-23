import type { Cookies } from '@sveltejs/kit';
import { getDb } from './db.ts';
import {
	createSession,
	deleteSession,
	SESSION_COOKIE,
	SESSION_LIFETIME_SECONDS
} from './sessions.ts';

/** Signs this browser in. */
export function startSession(cookies: Cookies, url: URL): void {
	setSessionCookie(cookies, url, createSession(getDb(), Math.floor(Date.now() / 1000)));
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
	if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\'))
		return '/';
	return value;
}
