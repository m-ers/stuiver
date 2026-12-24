import { companyValues, saveSection, savedScheme } from '#lib/server/company-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
	values: companyValues(),
	savedScheme: savedScheme() ?? null
});

export const actions: Actions = {
	default: (event) => saveSection('vat', event)
};
