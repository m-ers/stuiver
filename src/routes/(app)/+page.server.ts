import { missingForInvoices } from '#lib/company.ts';
import { partOfDay } from '#lib/greeting.ts';
import { getCompany } from '#lib/server/company.ts';
import { getDb } from '#lib/server/db.ts';
import { getName } from '#lib/server/profile.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const db = getDb();
	return {
		partOfDay: partOfDay(new Date()),
		name: getName(db),
		companyComplete: missingForInvoices(getCompany(db)).length === 0
	};
};
