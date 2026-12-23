import { fail, redirect } from '@sveltejs/kit';
import { texts } from '#lib/i18n/index.ts';
import { createAdmin } from '#lib/server/admin.ts';
import { getDb } from '#lib/server/db.ts';
import { passwordProblem } from '#lib/server/password.ts';
import { getName, saveName } from '#lib/server/profile.ts';
import { startSession } from '#lib/server/session-cookie.ts';
import { checkName } from '#lib/validation.ts';
import type { Actions, PageServerLoad } from './$types';

// The name is asked once. After a password reset it is still known, and this screen
// only asks for a new password.
export const load: PageServerLoad = ({ url }) => ({
	configuredOrigin: url.origin,
	askName: getName(getDb()) === ''
});

export const actions: Actions = {
	default: async ({ request, cookies, url, locals }) => {
		const t = texts(locals.language);
		const db = getDb();
		const form = await request.formData();
		const askName = getName(db) === '';
		const name = checkName(String(form.get('name') ?? ''), t);
		const password = String(form.get('password') ?? '');
		const repeat = String(form.get('repeat') ?? '');

		const errors: { name?: string; password?: string; repeat?: string } = {};
		if (askName && !name.ok) errors.name = name.error;
		const problem = passwordProblem(password, t);
		if (problem) errors.password = problem;
		else if (password !== repeat) errors.repeat = t.password.mismatch;
		if (errors.name || errors.password || errors.repeat) {
			return fail(400, { errors, name: String(form.get('name') ?? '') });
		}

		// A password that already exists is never replaced from this screen.
		if (!(await createAdmin(db, password))) redirect(303, '/login');
		if (askName && name.ok) saveName(db, name.value);

		startSession(cookies, url);
		redirect(303, '/');
	}
};
