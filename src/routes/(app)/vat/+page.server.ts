import { todayInTheNetherlands, yearOf } from '#lib/dates.ts';
import { getCompany } from '#lib/server/company.ts';
import { getDb } from '#lib/server/db.ts';
import { turnoverOfYear } from '#lib/server/invoices.ts';
import { listReturns } from '#lib/server/vat-returns.ts';
import { korMeter } from '#lib/tax/kor.ts';
import { hasRules, rulesFor } from '#lib/tax/rules/index.ts';
import { periodDueDate, periodKey } from '#lib/vat-period.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const db = getDb();
	const today = todayInTheNetherlands();
	const year = yearOf(today);
	const kor = getCompany(db).vatScheme === 'kor' && hasRules(year);
	return {
		periods: listReturns(db, today).map((period) => ({
			key: periodKey(period),
			year: period.year,
			unit: period.unit,
			n: period.n,
			state: period.state,
			total: period.figures.total,
			due: periodDueDate(period)
		})),
		kor: kor ? { year, ...korMeter(turnoverOfYear(db, year), rulesFor(year)) } : null
	};
};
