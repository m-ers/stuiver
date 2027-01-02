import type { VatPeriod } from './company.ts';
import type { IsoDate } from './dates.ts';
import { saleVatDate, type VatReturn } from './tax/vat-return.ts';

/* A period of the VAT return: its name in an address, its days and where it stands. */

/** `n` is the month (1 to 12) or the quarter (1 to 4); 1 for a year. */
export type Period = { year: number; unit: VatPeriod; n: number };

/** "2027-3" for a quarter, "2027-m11" for a month, "2027-y" for a year. */
export const periodKey = ({ year, unit, n }: Period) =>
	unit === 'quarter' ? `${year}-${n}` : unit === 'month' ? `${year}-m${n}` : `${year}-y`;

/** Reads what `periodKey` writes. Null for anything else. */
export function parsePeriod(text: string): Period | null {
	const match = /^(\d{4})-(?:([1-4])|m([1-9]|1[0-2])|(y))$/.exec(text);
	if (!match) return null;
	const year = Number(match[1]);
	if (match[2]) return { year, unit: 'quarter', n: Number(match[2]) };
	if (match[3]) return { year, unit: 'month', n: Number(match[3]) };
	return { year, unit: 'year', n: 1 };
}

/** How the return is filed from the year `since` on, until the next choice. */
export type PeriodChoice = { since: number; period: VatPeriod };

/** How a year is divided. `choices` runs from the oldest to the newest. */
export const unitIn = (choices: readonly PeriodChoice[], year: number): VatPeriod =>
	(choices.findLast((choice) => choice.since <= year) ?? choices[0])?.period ?? 'quarter';

const MONTHS: Record<VatPeriod, number> = { month: 1, quarter: 3, year: 12 };

const iso = (year: number, month: number, day: number) =>
	new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);

/** The first and the last day of a period. */
export function periodDates({ year, unit, n }: Period): { from: IsoDate; to: IsoDate } {
	const last = n * MONTHS[unit];
	// Day 0 of the next month is the last day of this one.
	return { from: iso(year, last - MONTHS[unit] + 1, 1), to: iso(year, last + 1, 0) };
}

/**
 * The last day for the return and the payment: the end of the month after a month or a
 * quarter. A yearly return has to be in before 1 April.
 */
export function periodDueDate(period: Period): IsoDate {
	if (period.unit === 'year') return `${period.year + 1}-03-31`;
	return iso(period.year, period.n * MONTHS[period.unit] + 2, 0);
}

/** The period of this kind that a date falls in. */
export function periodOf(date: IsoDate, unit: VatPeriod): Period {
	const month = Number(date.slice(5, 7));
	return { year: Number(date.slice(0, 4)), unit, n: Math.ceil(month / MONTHS[unit]) };
}

/**
 * The period right after one that is exactly a calendar month, quarter or year: all of 2027
 * after all of 2026. Null for any other stretch of days: what comes after it is anyone's guess.
 */
export function followingPeriod(dates: { from: IsoDate; to: IsoDate }) {
	for (const unit of ['month', 'quarter', 'year'] as const) {
		const period = periodOf(dates.from, unit);
		const { from, to } = periodDates(period);
		// One past the last of a year is the first of the next: the dates carry over.
		if (from === dates.from && to === dates.to) return periodDates({ ...period, n: period.n + 1 });
	}
	return null;
}

/**
 * The date that decides the quarter of an invoice. A credit note counts on its own date:
 * it carries the day of supply of the invoice it takes back, which must not pull it into
 * the quarter of that invoice.
 */
export const invoiceVatDate = (invoice: {
	invoiceDate: IsoDate;
	deliveryDate: IsoDate;
	isCreditNote: boolean;
}): IsoDate =>
	invoice.isCreditNote
		? invoice.invoiceDate
		: saleVatDate(invoice.invoiceDate, invoice.deliveryDate);

/**
 * Every period from the one of `first` up to the one of `today`, the latest first.
 * `unitOf` says how a year is divided.
 */
export function periodsBetween(
	first: IsoDate,
	today: IsoDate,
	unitOf: (year: number) => VatPeriod
): Period[] {
	const periods: Period[] = [];
	const start = first < today ? first : today;
	for (let year = Number(start.slice(0, 4)); year <= Number(today.slice(0, 4)); year++) {
		const unit = unitOf(year);
		for (let n = 1; n <= 12 / MONTHS[unit]; n++) {
			const { from, to } = periodDates({ year, unit, n });
			if (to >= start && from <= today) periods.unshift({ year, unit, n });
		}
	}
	return periods;
}

/**
 * Whether two returns put the same amounts in every box.
 */
export const sameFigures = (a: VatReturn, b: VatReturn) =>
	(Object.keys(a) as (keyof VatReturn)[]).every(
		(box) => JSON.stringify(a[box]) === JSON.stringify(b[box])
	);

/**
 * Where a period stands.
 * - running: not over yet.
 * - open: over, to be filed before the due date.
 * - late: past the due date and not marked as filed.
 * - filed: marked as filed, and the figures are still the same.
 * - changed: filed, but an invoice or cost of the period was changed since.
 * - none: no return has to be filed.
 */
export type PeriodState = 'running' | 'open' | 'late' | 'filed' | 'changed' | 'none';

export function periodState(
	period: Period,
	today: IsoDate,
	options: { needed: boolean; figures: VatReturn; filed: VatReturn | null }
): PeriodState {
	if (options.filed) return sameFigures(options.filed, options.figures) ? 'filed' : 'changed';
	if (!options.needed) return 'none';
	if (today <= periodDates(period).to) return 'running';
	return today <= periodDueDate(period) ? 'open' : 'late';
}

/** Adds the boxes of one return to those of another, or with -1 takes them off. */
export function combine(a: VatReturn, b: VatReturn, sign: 1 | -1 = 1): VatReturn {
	const sum = structuredClone(a);
	for (const box of Object.keys(sum) as (keyof VatReturn)[]) {
		const from = b[box];
		if (typeof from === 'number') (sum[box] as number) += sign * from;
		else {
			const into = sum[box] as Record<string, number>;
			for (const [column, amount] of Object.entries(from)) into[column]! += sign * amount;
		}
	}
	return sum;
}

/** Whether there is nothing in any box. */
export const isEmpty = (figures: VatReturn) =>
	Object.values(figures).every((box) =>
		typeof box === 'number' ? box === 0 : Object.values(box).every((amount) => amount === 0)
	);

/**
 * The return to think of now, of periods given the latest first: the oldest one that is
 * over and not filed, or else the one that is running. Null when none has to be filed.
 */
export function nextToFile<T extends { state: PeriodState }>(periods: readonly T[]): T | null {
	return (
		periods.findLast((period) => period.state === 'late' || period.state === 'open') ??
		periods.find((period) => period.state === 'running') ??
		null
	);
}
