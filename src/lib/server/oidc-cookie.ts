import type { Cookies } from '@sveltejs/kit';
import { FLOW_LIFETIME_SECONDS } from './oidc.ts';

// Ties a sign-in with Pocket ID to the browser that started it. "lax", because the browser
// comes back from another website.
const NAME = 'stuiver_oidc';
const PATH = '/auth/pocket-id';

export function setFlowCookie(cookies: Cookies, url: URL, value: string): void {
	cookies.set(NAME, value, {
		path: PATH,
		httpOnly: true,
		sameSite: 'lax',
		secure: url.protocol === 'https:',
		maxAge: FLOW_LIFETIME_SECONDS
	});
}

/** Reads the cookie and removes it: it is good for one answer. */
export function takeFlowCookie(cookies: Cookies, url: URL): string | undefined {
	const value = cookies.get(NAME);
	// Said again, because over plain http a browser ignores a "secure" removal.
	cookies.delete(NAME, { path: PATH, secure: url.protocol === 'https:' });
	return value;
}
