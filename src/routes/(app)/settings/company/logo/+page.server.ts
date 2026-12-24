import { fail, redirect } from '@sveltejs/kit';
import { texts } from '#lib/i18n/index.ts';
import { largestSize, MAX_LOGO_BYTES, parseLogoSize } from '#lib/logo.ts';
import { getDb } from '#lib/server/db.ts';
import { exampleInvoice } from '#lib/server/example-invoice.ts';
import {
	checkLogo,
	currentLogo,
	getLogo,
	logoShape,
	setLogo,
	setLogoSize
} from '#lib/server/logo.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const db = getDb();
	const current = currentLogo(db);
	const shape = current && logoShape(getLogo(db, current.id)!);
	return {
		logo: current ? { ...current, max: largestSize(shape!.width, shape!.height) } : null,
		example: exampleInvoice(db, texts(locals.language))
	};
};

export const actions: Actions = {
	/** A new file, a new size for the logo there is, or both. */
	save: async ({ request, locals }) => {
		const t = texts(locals.language).logo;
		const db = getDb();
		const data = await request.formData();
		const size = parseLogoSize(data.get('size'));
		const file = data.get('logo');
		if (!(file instanceof File) || file.size === 0) {
			if (!currentLogo(db)) return fail(400, { error: t.problems.missing });
			setLogoSize(db, size);
			redirect(303, '/settings?saved=logo');
		}
		if (file.size > MAX_LOGO_BYTES) return fail(400, { error: t.problems['too-large'] });
		const logo = checkLogo(Buffer.from(await file.arrayBuffer()));
		if (typeof logo === 'string') return fail(400, { error: t.problems[logo] });
		setLogo(db, logo, size);
		redirect(303, '/settings?saved=logo');
	},

	remove: () => {
		setLogo(getDb(), null);
		redirect(303, '/settings/company/logo');
	}
};
