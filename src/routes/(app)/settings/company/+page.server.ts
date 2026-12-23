import { fail, redirect } from '@sveltejs/kit';
import { readCompanyForm, toFormValues, type CompanyFormErrors } from '#lib/company.ts';
import { texts } from '#lib/i18n/index.ts';
import { getCompany, saveCompany } from '#lib/server/company.ts';
import { getDb } from '#lib/server/db.ts';
import { returnPath } from '#lib/server/params.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
	values: toFormValues(getCompany(getDb()))
});

export const actions: Actions = {
	default: async ({ request, locals, url }) => {
		const { values, errors, company } = readCompanyForm(
			await request.formData(),
			texts(locals.language)
		);
		if (!company) return fail(400, { values, errors, saved: false });
		saveCompany(getDb(), company);
		const back = returnPath(url);
		if (back) redirect(303, back);
		const none: CompanyFormErrors = {};
		return { values: toFormValues(company), errors: none, saved: true };
	}
};
