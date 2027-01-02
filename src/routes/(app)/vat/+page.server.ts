import { todayInTheNetherlands, yearOf } from '#lib/dates.ts';
import { vatSchemeOn } from '#lib/server/company.ts';
import { getDb } from '#lib/server/db.ts';
import { turnoverOfYear, turnoverPassed } from '#lib/server/invoices.ts';
import { listReturns } from '#lib/server/vat-returns.ts';
import { korMeter } from '#lib/tax/kor.ts';
import { hasRules, rulesFor } from '#lib/tax/rules/index.ts';
import { periodDueDate, periodKey } from '#lib/vat-period.ts';
import type { PageServerLoad } from './$types';

function meter(db: ReturnType<typeof getDb>, year: number) {
	const now = korMeter(turnoverOfYear(db, year), rulesFor(year));
	if (!turnoverPassed(db, year, now.limit)) return now;
	return { ...now, exceeded: true, remaining: 0 };
}

export const load: PageServerLoad = () => {
	const db = getDb();
	const today = todayInTheNetherlands();
	const year = yearOf(today);
	const kor = vatSchemeOn(db, today) === 'kor' && hasRules(year);
	return {
		today,
		periods: listReturns(db, today).map((period) => ({
			key: periodKey(period),
			year: period.year,
			unit: period.unit,
			n: period.n,
			state: period.state,
			total: period.figures.total,
			filed: period.filed !== null,
			payment: period.filed?.payment ?? null,
			due: periodDueDate(period)
		})),
		kor: kor ? { year, ...meter(db, year) } : null
	};
};
