import { yearOf } from '../dates.ts';
import type { Cents } from '../money.ts';
import { ACCOUNTS, type AccountId } from './accounts.ts';
import { accountBalances } from './balances.ts';
import type { Booking } from './bookings.ts';

/*
  The profit and loss statement and the balance sheet of a calendar year, worked out from
  the bookings. Years are not closed off in the ledger: the results of earlier years are
  added up here and shown as part of the equity.
*/

export type AccountAmount = { account: AccountId; amount: Cents };

export type YearOverview = {
	revenue: AccountAmount[];
	expenses: AccountAmount[];
	revenueTotal: Cents;
	expenseTotal: Cents;
	/** Above zero is profit, below zero is loss. */
	result: Cents;
	/** The balance sheet at the end of the year, or as far as it has been booked. */
	assets: AccountAmount[];
	liabilities: AccountAmount[];
	/** What the owner put in less what was taken out; the results are listed apart. */
	privatePutIn: Cents;
	/** What was on the business account before the books began. */
	openingBalance: Cents;
	/** All VAT accounts set off: above zero is still to be paid, below zero to be received. */
	vatDue: Cents;
	earlierResult: Cents;
	assetsTotal: Cents;
	/** Equity: what was put in and the results of this and earlier years. */
	equityTotal: Cents;
	liabilitiesTotal: Cents;
};

const total = (rows: readonly AccountAmount[]) => rows.reduce((sum, row) => sum + row.amount, 0);

export function yearOverview(bookings: readonly Booking[], year: number): YearOverview {
	const balances = accountBalances(bookings, { from: `${year}-01-01`, to: `${year}-12-31` });
	const revenue: AccountAmount[] = [];
	const expenses: AccountAmount[] = [];
	const assets: AccountAmount[] = [];
	const liabilities: AccountAmount[] = [];
	let privatePutIn = 0;
	let openingBalance = 0;
	let vatDue = 0;
	let earlierResult = 0;

	for (const { id: account, kind, opening, debit, credit, closing } of balances) {
		// "0 -" and not a minus sign, which would make a "minus zero" of nothing.
		if (kind === 'revenue' || kind === 'expense') {
			earlierResult -= opening;
			const amount = kind === 'revenue' ? credit - debit : debit - credit;
			if (amount !== 0) (kind === 'revenue' ? revenue : expenses).push({ account, amount });
		} else if (account.startsWith('vat-')) {
			vatDue -= closing;
		} else if (kind === 'asset') {
			// The business account is always listed, also when nothing is booked on it.
			if (closing !== 0 || account === 'bank') assets.push({ account, amount: closing });
		} else if (kind === 'liability') {
			if (closing !== 0) liabilities.push({ account, amount: 0 - closing });
		} else if (account === 'opening') {
			openingBalance -= closing;
		} else {
			privatePutIn -= closing;
		}
	}

	const revenueTotal = total(revenue);
	const expenseTotal = total(expenses);
	const result = revenueTotal - expenseTotal;
	return {
		revenue,
		expenses,
		revenueTotal,
		expenseTotal,
		result,
		assets,
		liabilities,
		privatePutIn,
		openingBalance,
		vatDue,
		earlierResult,
		assetsTotal: total(assets) + Math.max(0, -vatDue),
		equityTotal: openingBalance + privatePutIn + earlierResult + result,
		liabilitiesTotal: total(liabilities) + Math.max(0, vatDue)
	};
}

export type MonthAmounts = { revenue: Cents; expenses: Cents };

/** Turnover and costs of each month of a year, January first. */
export function monthlyAmounts(bookings: readonly Booking[], year: number): MonthAmounts[] {
	const kinds = new Map(ACCOUNTS.map((account) => [account.id, account.kind]));
	const months = Array.from({ length: 12 }, () => ({ revenue: 0, expenses: 0 }));
	for (const booking of bookings) {
		if (yearOf(booking.date) !== year) continue;
		const month = months[Number(booking.date.slice(5, 7)) - 1]!;
		for (const { account, amount } of booking.lines) {
			if (kinds.get(account) === 'revenue') month.revenue -= amount;
			else if (kinds.get(account) === 'expense') month.expenses += amount;
		}
	}
	return months;
}

/**
 * The years there is something to show of, the latest first: from the first booking up to
 * this year, or further when something is dated later.
 */
export function ledgerYears(bookings: readonly Booking[], thisYear: number): number[] {
	const years = [thisYear, ...bookings.map((booking) => yearOf(booking.date))];
	const first = Math.min(...years);
	return Array.from({ length: Math.max(...years) - first + 1 }, (_, i) => first + i).reverse();
}
