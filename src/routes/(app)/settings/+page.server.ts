import { redirect } from '@sveltejs/kit';
import { missingForInvoices } from '#lib/company.ts';
import { todayInTheNetherlands, yearOf } from '#lib/dates.ts';
import { getCompany, vatSchemes } from '#lib/server/company.ts';
import { listAccounts } from '#lib/server/bank-accounts.ts';
import { getDb } from '#lib/server/db.ts';
import { currentLogoId } from '#lib/server/logo.ts';
import { nextNumber } from '#lib/server/invoices.ts';
import { getName } from '#lib/server/profile.ts';
import { endSession } from '#lib/server/session-cookie.ts';
import { readTheme, THEME_COOKIE } from '#lib/theme.ts';
import { schemeOn } from '#lib/vat-scheme.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ cookies, url }) => {
	const db = getDb();
	const today = todayInTheNetherlands();
	const schemes = vatSchemes(db);
	// The scheme of today; a change that was filled in ahead is said next to it.
	const company = { ...getCompany(db), vatScheme: schemeOn(schemes, today) };
	return {
		company,
		saved: url.searchParams.get('saved'),
		planned: schemes.filter((change) => change.since > today),
		missing: missingForInvoices(company),
		logo: currentLogoId(db),
		theme: readTheme(cookies.get(THEME_COOKIE)),
		bankAccounts: listAccounts(db).length,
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
