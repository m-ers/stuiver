import { fail } from '@sveltejs/kit';
import { texts } from '#lib/i18n/index.ts';
import { getDb } from '#lib/server/db.ts';
import { getName, saveName } from '#lib/server/profile.ts';
import { checkName } from '#lib/validation.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ name: getName(getDb()) });

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const typed = String((await request.formData()).get('name') ?? '');
		const name = checkName(typed, texts(locals.language));
		if (!name.ok) return fail(400, { name: typed, error: name.error, saved: false });
		saveName(getDb(), name.value);
		return { name: name.value, error: undefined, saved: true };
	}
};
