import { error, redirect } from '@sveltejs/kit';
import { finishSignIn, oidcConfig } from '#lib/server/oidc.ts';
import { takeFlowCookie } from '#lib/server/oidc-cookie.ts';
import { startSession } from '#lib/server/session-cookie.ts';
import type { RequestHandler } from './$types';

/** Where the provider sends the browser back to. */
export const GET: RequestHandler = async ({ url, cookies }) => {
	const config = oidcConfig();
	if (!config) error(404);

	const result = await finishSignIn(
		config,
		url.searchParams,
		takeFlowCookie(cookies, url),
		Math.floor(Date.now() / 1000)
	);
	if (!result.ok) redirect(303, `/login?pocketid=${result.problem}`);

	startSession(cookies, url);
	redirect(303, result.next);
};
