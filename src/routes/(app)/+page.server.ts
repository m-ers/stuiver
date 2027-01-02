import { missingForInvoices } from '#lib/company.ts';
import { owedTo } from '#lib/cost.ts';
import { daysBetween, todayInTheNetherlands, yearOf } from '#lib/dates.ts';
import { partOfDay } from '#lib/greeting.ts';
import { openAmount, outstandingOf } from '#lib/invoice.ts';
import { ledgerYears, monthlyAmounts } from '#lib/ledger/year.ts';
import { monthsOf, neighbour, otherLength, overviewPeriod } from '#lib/overview-period.ts';
import { countOpenLines } from '#lib/server/bank.ts';
import { getCompany, vatSchemeOn, vatSchemes } from '#lib/server/company.ts';
import { countDrafts } from '#lib/server/cost-drafts.ts';
import { listCosts } from '#lib/server/costs.ts';
import { getDb, snapshotState } from '#lib/server/db.ts';
import { listInvoices } from '#lib/server/invoices.ts';
import { readBookings } from '#lib/server/ledger.ts';
import { getName } from '#lib/server/profile.ts';
import { listReturns, type PeriodReturn } from '#lib/server/vat-returns.ts';
import { nextToFile, periodDates, periodDueDate, periodKey, type Period } from '#lib/vat-period.ts';
import { standardWithin } from '#lib/vat-scheme.ts';
import type { PageServerLoad } from './$types';

const UNITS = ['year', 'quarter', 'month'] as const;

/**
 * The return to think of now, and the filed ones that are not paid yet: what is due first
 * comes first. Money that comes back asks for nothing, so it comes last.
 */
function vatToDo(returns: PeriodReturn[], next: PeriodReturn | null, today: string) {
	const unpaid = returns.filter((one) => one.filed?.payment?.state === 'open');
	return [...(next ? [next] : []), ...unpaid]
		.map((one) => {
			const due = periodDueDate(one);
			return {
				key: periodKey(one),
				year: one.year,
				unit: one.unit,
				n: one.n,
				state: one.state,
				filedOn: one.filed?.on ?? null,
				total: one.filed?.payment?.amount ?? one.figures.total,
				due,
				daysLeft: daysBetween(today, due)
			};
		})
		.sort((a, b) => {
			const comesBack = (one: typeof a) => Number(one.filedOn !== null && one.total < 0);
			return comesBack(a) - comesBack(b) || a.due.localeCompare(b.due);
		});
}

export const load: PageServerLoad = ({ url }) => {
	const db = getDb();
	const today = todayInTheNetherlands();
	const invoices = listInvoices(db);
	const bookings = readBookings(db);
	const returns = listReturns(db, today);
	const next = nextToFile(returns);

	const years = ledgerYears(bookings, yearOf(today));
	// In January the year to look at is the one that still has to be closed.
	const closing = next && next.state !== 'running' ? next.year : yearOf(today);
	const period = overviewPeriod(url.searchParams.get('period'), today, years, closing);
	const months = monthlyAmounts(bookings, period.year);
	const { first, end } = monthsOf(period);
	const shown = months.slice(first, end);
	const keyOf = (other: Period | null) => other && periodKey(other);

	return {
		partOfDay: partOfDay(new Date()),
		name: getName(db),
		/** Why the copy for the backup could not be written; nothing when it is fine. */
		copyProblem: snapshotState().problem,
		companyMissing: missingForInvoices({ ...getCompany(db), vatScheme: vatSchemeOn(db, today) }),
		/** Whether turnover and costs can be called amounts without VAT. */
		deductsVat: standardWithin(
			vatSchemes(db),
			periodDates({ year: period.year, unit: 'month', n: first + 1 }).from,
			periodDates({ year: period.year, unit: 'month', n: end }).to
		),
		today,
		empty: invoices.length === 0 && bookings.length === 0,
		period,
		previous: keyOf(neighbour(period, -1, years)),
		next: keyOf(neighbour(period, 1, years)),
		lengths: UNITS.map((unit) => ({
			unit,
			key: periodKey(otherLength(period, unit, today))
		})),
		months,
		selected: { first, end },
		turnover: shown.reduce((sum, month) => sum + month.revenue, 0),
		costs: shown.reduce((sum, month) => sum + month.expenses, 0),
		openInvoices: invoices
			.filter((invoice) => openAmount(invoice) > 0)
			.sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
		...outstandingOf(invoices, today),
		// What is still to be paid to suppliers.
		toPay: owedTo(listCosts(db), today),
		drafts: countDrafts(db),
		invoiceDrafts: invoices.filter((invoice) => invoice.status === 'draft').length,
		bankLines: countOpenLines(db),
		// Filed returns that were changed since and have to be corrected by hand.
		toCorrect: returns
			.filter((one) => one.outstanding && !one.outstanding.carriedTo)
			.map((one) => ({ key: periodKey(one), year: one.year, unit: one.unit, n: one.n })),
		vat: vatToDo(returns, next, today)
	};
};
