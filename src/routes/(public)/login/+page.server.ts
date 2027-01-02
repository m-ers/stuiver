import { fail, redirect } from '@sveltejs/kit';
import { texts } from '#lib/i18n/index.ts';
import { checkAdminPassword } from '#lib/server/admin.ts';
import { getDb } from '#lib/server/db.ts';
import { askedDiskProblem } from '#lib/server/disk.ts';
import { loginThrottle, senderOf, waitMessage } from '#lib/server/login-throttle.ts';
import { oidcConfig } from '#lib/server/oidc.ts';
import { MAX_PASSWORD_LENGTH } from '#lib/server/password.ts';
import { safeReturnPath, startSession } from '#lib/server/session-cookie.ts';
import type { Actions, PageServerLoad } from './$types';

// What can go wrong with Pocket ID, as named in the address of this screen.
const PROBLEMS = ['refused', 'failed', 'unavailable'] as const;

export const load: PageServerLoad = ({ url }) => {
	const problem = url.searchParams.get('pocketid');
	return {
		configuredOrigin: url.origin,
		/** The address that starts signing in with Pocket ID; nothing when it is not set up. */
		pocketId: oidcConfig()
			? `/auth/pocket-id?next=${encodeURIComponent(safeReturnPath(url.searchParams.get('next')))}`
			: undefined,
		pocketIdProblem: PROBLEMS.find((known) => known === problem),
		diskProblem: askedDiskProblem(url)
	};
};

export const actions: Actions = {
	default: async ({ request, cookies, url, locals, getClientAddress }) => {
		const t = texts(locals.language);
		const tooManyAttempts = (waitMs: number) => t.login.tooManyAttempts(waitMessage(waitMs, t));

		// The attempt is counted before the password is checked (see login-throttle.ts).
		const sender = senderOf(getClientAddress);
		const wait = loginThrottle.begin(sender, Date.now());
		if (wait > 0) return fail(429, { message: tooManyAttempts(wait) });

		const form = await request.formData();
		const password = String(form.get('password') ?? '');
		const correct =
			password.length <= MAX_PASSWORD_LENGTH && (await checkAdminPassword(getDb(), password));

		if (!correct) {
			const blocked = loginThrottle.fail(sender, Date.now());
			return fail(blocked > 0 ? 429 : 400, {
				message: blocked > 0 ? tooManyAttempts(blocked) : t.login.wrongPassword
			});
		}

		loginThrottle.succeed(sender);
		startSession(cookies, url);
		redirect(303, safeReturnPath(url.searchParams.get('next')));
	}
};
