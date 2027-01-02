import type { VatPeriod } from './company.ts';
import type { IsoDate } from './dates.ts';
import { parsePeriod, periodDates, periodOf, type Period } from './vat-period.ts';

/*
  The period the start page looks at: a year, a quarter or a month. It is written in the
  address the way the VAT return writes its periods.
*/

/**
 * The period the address asks for. When it names none there is data for, it is the year
 * given as `usual`, or this year when there is no data for that one either.
 */
export function overviewPeriod(
	asked: string | null,
	today: IsoDate,
	years: readonly number[],
	usual?: number
): Period {
	const period = asked === null ? null : parsePeriod(asked);
	if (period && years.includes(period.year)) return period;
	if (usual !== undefined && years.includes(usual)) return { year: usual, unit: 'year', n: 1 };
	return periodOf(today, 'year');
}

/**
 * The period of another length that goes with this one: the one that holds today when
 * today falls inside, and else the one at the end.
 */
export function otherLength(period: Period, unit: VatPeriod, today: IsoDate): Period {
	const { from, to } = periodDates(period);
	return periodOf(today >= from && today <= to ? today : to, unit);
}

/** The period before (-1) or after (1) this one, or null outside the years with data. */
export function neighbour(period: Period, step: -1 | 1, years: readonly number[]): Period | null {
	const count = { year: 1, quarter: 4, month: 12 }[period.unit];
	const at = period.year * count + (period.n - 1) + step;
	const year = Math.floor(at / count);
	return years.includes(year) ? { year, unit: period.unit, n: (at % count) + 1 } : null;
}

/** The months of the year that the period covers, January being 0: from and up to. */
export function monthsOf(period: Period): { first: number; end: number } {
	const { from, to } = periodDates(period);
	return { first: Number(from.slice(5, 7)) - 1, end: Number(to.slice(5, 7)) };
}
