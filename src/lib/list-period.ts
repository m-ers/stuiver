import { yearOf, type IsoDate } from './dates.ts';
import type { Cents } from './money.ts';
import { parsePeriod, periodDates, type Period } from './vat-period.ts';

/*
  The lists of invoices and costs can be narrowed down to a year, a quarter or a month. In
  the address a period is written as in the VAT return: "2026-y", "2026-3" or "2026-m11".
*/

/** Null stands for all periods. */
export type ListPeriod = Period | null;

export const readPeriod = (params: URLSearchParams): ListPeriod =>
	parsePeriod(params.get('period') ?? '');

export function inPeriod(date: IsoDate, period: ListPeriod): boolean {
	if (!period) return true;
	const { from, to } = periodDates(period);
	return date >= from && date <= to;
}

/** The years that the dates fall in, the latest first. */
export const yearsOf = (dates: readonly IsoDate[]): number[] =>
	[...new Set(dates.map(yearOf))].sort((a, b) => b - a);

/** What the rows of a list add up to, without and with VAT. */
export type Totals = { count: number; net: Cents; total: Cents };

export const totalsOf = <T>(
	rows: readonly T[],
	amounts: (row: T) => { net: Cents; total: Cents }
): Totals =>
	rows.reduce<Totals>(
		(sum, row) => {
			const { net, total } = amounts(row);
			return { count: sum.count + 1, net: sum.net + net, total: sum.total + total };
		},
		{ count: 0, net: 0, total: 0 }
	);
