import { fail, redirect } from '@sveltejs/kit';
import { readCompanyForm, toFormValues, type CompanyFormErrors } from '#lib/company.ts';
import { texts } from '#lib/i18n/index.ts';
import { getCompany, saveCompany, vatSchemes } from '#lib/server/company.ts';
import { getDb } from '#lib/server/db.ts';
import { returnPath } from '#lib/server/params.ts';
import type { Actions, PageServerLoad } from './$types';

/** The scheme chosen before; none as long as nothing was saved. */
const savedScheme = () => vatSchemes(getDb()).at(-1)?.scheme;

export const load: PageServerLoad = () => ({
	values: toFormValues(getCompany(getDb())),
	savedScheme: savedScheme() ?? null
});

export const actions: Actions = {
	default: async ({ request, locals, url }) => {
		const form = await request.formData();
		const { values, errors, company, since } = readCompanyForm(
			form,
			texts(locals.language),
			savedScheme()
		);
		if (!company) return fail(400, { values, errors, saved: false });
		saveCompany(getDb(), company, since);
		const back = returnPath(url);
		if (back) redirect(303, back);
		const none: CompanyFormErrors = {};
		return { values: toFormValues(company), errors: none, saved: true };
	}
};
