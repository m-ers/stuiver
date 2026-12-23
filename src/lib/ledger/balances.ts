import { isIsoDate, type IsoDate } from '../dates.ts';
import type { Cents } from '../money.ts';
import { ACCOUNTS, type Account, type AccountId } from './accounts.ts';
import type { Booking } from './bookings.ts';

/** A period, its first and last day included. */
export type Period = { from: IsoDate; to: IsoDate };

/**
 * How an account stands over a period. `opening` and `closing` are above zero for a debit
 * balance and below zero for a credit balance; `debit` and `credit` are what was booked
 * on each side during the period, both written as positive amounts.
 */
export type AccountBalance = Account & {
	opening: Cents;
	debit: Cents;
	credit: Cents;
	closing: Cents;
};

/**
 * The balance of every account of the chart over a period.
 *
 * `opening` counts everything before the period, for every account: years are not closed
 * off. So the result of a period is `debit - credit` of the revenue and expense accounts,
 * while their `closing` runs on from the first booking.
 */
export function accountBalances(bookings: readonly Booking[], period: Period): AccountBalance[] {
	const { from, to } = period;
	if (!isIsoDate(from) || !isIsoDate(to) || from > to) {
		throw new RangeError(`Not a period: ${from} to ${to}`);
	}
	const balances = new Map<AccountId, AccountBalance>(
		ACCOUNTS.map((account) => [
			account.id,
			{ ...account, opening: 0, debit: 0, credit: 0, closing: 0 }
		])
	);
	for (const booking of bookings) {
		if (booking.date > to) continue;
		for (const { account, amount } of booking.lines) {
			const balance = balances.get(account)!;
			if (booking.date < from) balance.opening += amount;
			else if (amount > 0) balance.debit += amount;
			else balance.credit -= amount;
			balance.closing += amount;
		}
	}
	return [...balances.values()];
}
