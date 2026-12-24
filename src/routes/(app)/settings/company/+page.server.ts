import { companyValues, saveSection } from '#lib/server/company-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
	values: companyValues()
});

export const actions: Actions = {
	default: (event) => saveSection('business', event)
};
