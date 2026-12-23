import { missingForInvoices } from '#lib/company.ts';
import { todayInTheNetherlands } from '#lib/dates.ts';
import { partOfDay } from '#lib/greeting.ts';
import { outstandingOf } from '#lib/invoice.ts';
import { getCompany } from '#lib/server/company.ts';
import { getDb } from '#lib/server/db.ts';
import { listInvoices } from '#lib/server/invoices.ts';
import { getName } from '#lib/server/profile.ts';
import type { PageServerLoad } from './$types';

const RECENT = 5;

export const load: PageServerLoad = () => {
	const db = getDb();
	const today = todayInTheNetherlands();
	const invoices = listInvoices(db);

	return {
		partOfDay: partOfDay(new Date()),
		name: getName(db),
		companyComplete: missingForInvoices(getCompany(db)).length === 0,
		today,
		recentInvoices: invoices.slice(0, RECENT),
		...outstandingOf(invoices, today)
	};
};
