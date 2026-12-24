import { redirect } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { DEFAULT_LANGUAGE } from '#lib/i18n/index.ts';
import { hasAdmin } from '#lib/server/admin.ts';
import { removeUnfinishedBackups } from '#lib/server/backup.ts';
import { dataDir, getDb, keepSnapshotFresh } from '#lib/server/db.ts';
import { oidcConfig } from '#lib/server/oidc.ts';
import { setSessionCookie } from '#lib/server/session-cookie.ts';
import { deleteExpiredSessions, SESSION_COOKIE, validateSession } from '#lib/server/sessions.ts';
import { readTheme, THEME_COOKIE, themeColors } from '#lib/theme.ts';

const nowSeconds = () => Math.floor(Date.now() / 1000);

// Signing in with Pocket ID, when that is set up: open to whoever is not signed in yet.
const POCKET_ID_PATHS = ['/auth/pocket-id', '/auth/pocket-id/callback'];

/** Runs once when the server starts: opens the database and brings it up to date. */
export const init: ServerInit = () => {
	deleteExpiredSessions(getDb(), nowSeconds());
	removeUnfinishedBackups(dataDir);
	keepSnapshotFresh();
};

/**
 * Every request passes through here. Nothing of the bookkeeping is reachable
 * without signing in; a fresh installation first asks for a password.
 */
export const handle: Handle = async ({ event, resolve }) => {
	const { pathname, search } = event.url;
	if (pathname === '/healthz') return resolve(event);

	// One language for now. A second one is chosen here.
	event.locals.language = DEFAULT_LANGUAGE;

	const db = getDb();
	const token = event.cookies.get(SESSION_COOKIE);
	const session = token ? validateSession(db, token, nowSeconds()) : 'none';
	event.locals.signedIn = session !== 'none';
	// The session was renewed for thirty days: the browser's cookie gets the same thirty days.
	if (token && session === 'renewed') setSessionCookie(event.cookies, event.url, token);

	const viaPocketId = POCKET_ID_PATHS.includes(pathname) && oidcConfig() !== undefined;

	// A fresh installation has no account yet, and Pocket ID can never create one.
	if (!hasAdmin(db)) {
		if (pathname !== '/welcome') redirect(303, '/welcome');
	} else if (!event.locals.signedIn) {
		if (pathname !== '/login' && !viaPocketId) {
			const target = pathname + search;
			redirect(303, target === '/' ? '/login' : `/login?next=${encodeURIComponent(target)}`);
		}
	} else if (pathname === '/welcome' || pathname === '/login' || viaPocketId) {
		redirect(303, '/');
	}

	const theme = readTheme(event.cookies.get(THEME_COOKIE));
	const colors = themeColors(theme);
	const response = await resolve(event, {
		transformPageChunk: ({ html }) =>
			html
				.replace('%lang%', event.locals.language)
				.replace('%theme%', theme)
				.replace('%theme-light%', colors.light)
				.replace('%theme-dark%', colors.dark)
	});
	response.headers.set('X-Content-Type-Options', 'nosniff');
	// No page may be put in a frame, except a receipt on a page of Stuiver itself.
	const framed =
		event.route.id === '/(app)/costs/[id]/receipt' ||
		event.route.id === '/(app)/costs/drafts/[id]/receipt';
	response.headers.set('X-Frame-Options', framed ? 'SAMEORIGIN' : 'DENY');
	response.headers.set('Referrer-Policy', 'same-origin');
	response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
	// Pages show private figures: a shared computer must not keep copies of them.
	if (!response.headers.has('Cache-Control')) response.headers.set('Cache-Control', 'no-store');
	return response;
};
