import { error, redirect } from '@sveltejs/kit';
import { beginSignIn, oidcConfig } from '#lib/server/oidc.ts';
import { setFlowCookie } from '#lib/server/oidc-cookie.ts';
import { safeReturnPath } from '#lib/server/session-cookie.ts';
import type { RequestHandler } from './$types';

/** "Inloggen met Pocket ID": sends the browser to the provider. */
export const GET: RequestHandler = async ({ url, cookies }) => {
	const config = oidcConfig();
	if (!config) error(404);

	const next = safeReturnPath(url.searchParams.get('next'));
	let flow;
	try {
		flow = await beginSignIn(
			config,
			`${url.origin}/auth/pocket-id/callback`,
			next,
			Math.floor(Date.now() / 1000)
		);
	} catch (problem) {
		console.warn('Pocket ID could not be reached.', problem);
		redirect(303, `/login?pocketid=unavailable&next=${encodeURIComponent(next)}`);
	}
	setFlowCookie(cookies, url, flow.cookie);
	redirect(303, flow.url, { external: [new URL(config.issuer).origin] });
};
