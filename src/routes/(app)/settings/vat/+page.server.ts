import { redirect } from '@sveltejs/kit';
import { vatPeriodYears } from '#lib/company.ts';
import { isIsoDate, todayInTheNetherlands } from '#lib/dates.ts';
import { companyValues, saveSection, savedScheme } from '#lib/server/company-form.ts';
import { getDb } from '#lib/server/db.ts';
import { returnPath } from '#lib/server/params.ts';
import { bringCostsAlong, leftBehind } from '#lib/server/scheme-change.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => ({
	values: companyValues(),
	savedScheme: savedScheme() ?? null,
	years: vatPeriodYears(todayInTheNetherlands()),
	left: leftBehind(getDb()),
	broughtAlong: url.searchParams.has('adjusted'),
	back: returnPath(url)
});

export const actions: Actions = {
	save: (event) => saveSection('vat', event),
	costs: async ({ request, url }) => {
		const since = String((await request.formData()).get('since') ?? '');
		bringCostsAlong(getDb(), isIsoDate(since) ? since : undefined);
		redirect(303, returnPath(url) ?? '/settings/vat?adjusted');
	}
};
