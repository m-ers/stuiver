import { fail } from '@sveltejs/kit';
import { texts } from '#lib/i18n/index.ts';
import { changeAdminPassword, checkAdminPassword } from '#lib/server/admin.ts';
import { getDb } from '#lib/server/db.ts';
import { loginThrottle, senderOf, waitMessage } from '#lib/server/login-throttle.ts';
import { MAX_PASSWORD_LENGTH, passwordProblem } from '#lib/server/password.ts';
import { deleteOtherSessions, SESSION_COOKIE } from '#lib/server/sessions.ts';
import type { Actions } from './$types';

type Errors = { current?: string; next?: string; repeat?: string };

export const actions: Actions = {
	default: async ({ request, cookies, locals, getClientAddress }) => {
		const t = texts(locals.language);
		const db = getDb();
		const form = await request.formData();
		const current = String(form.get('current') ?? '');
		const next = String(form.get('next') ?? '');
		const repeat = String(form.get('repeat') ?? '');

		const errors: Errors = {};
		// Guessing the current password is slowed down just like signing in.
		const sender = senderOf(getClientAddress);
		const wait = loginThrottle.begin(sender, Date.now());
		if (wait > 0) {
			errors.current = t.changePassword.tooManyAttempts(waitMessage(wait, t));
		} else if (current.length <= MAX_PASSWORD_LENGTH && (await checkAdminPassword(db, current))) {
			loginThrottle.succeed(sender);
		} else {
			loginThrottle.fail(sender, Date.now());
			errors.current = t.changePassword.wrongCurrent;
		}
		const problem = passwordProblem(next, t);
		if (problem) errors.next = problem;
		else if (next !== repeat) errors.repeat = t.password.mismatch;
		if (errors.current || errors.next || errors.repeat)
			return fail(400, { errors, changed: false });

		await changeAdminPassword(db, next);
		// Whoever knew the old password is signed out everywhere else.
		deleteOtherSessions(db, cookies.get(SESSION_COOKIE));
		const none: Errors = {};
		return { errors: none, changed: true };
	}
};
