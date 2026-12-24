import { redirect } from '@sveltejs/kit';
import { missingForInvoices } from '#lib/company.ts';
import { todayInTheNetherlands, yearOf } from '#lib/dates.ts';
import { getCompany, vatSchemes } from '#lib/server/company.ts';
import { getDb } from '#lib/server/db.ts';
import { nextNumber } from '#lib/server/invoices.ts';
import { getName } from '#lib/server/profile.ts';
import { endSession } from '#lib/server/session-cookie.ts';
import { schemeOn } from '#lib/vat-scheme.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const db = getDb();
	const today = todayInTheNetherlands();
	const schemes = vatSchemes(db);
	// The scheme of today; a change that was filled in ahead is said next to it.
	const company = { ...getCompany(db), vatScheme: schemeOn(schemes, today) };
	return {
		company,
		planned: schemes.filter((change) => change.since > today),
		missing: missingForInvoices(company),
		name: getName(db),
		nextInvoiceNumber: nextNumber(db, yearOf(today)),
		build: __BUILD_INFO__
	};
};

export const actions: Actions = {
	logout: ({ cookies }) => {
		endSession(cookies);
		redirect(303, '/login');
	}
};
