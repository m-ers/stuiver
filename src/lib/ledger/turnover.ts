import { daysBetween, type IsoDate } from '../dates.ts';
import type { Period } from '../invoice.ts';
import type { Cents } from '../money.ts';
import { vatOnExclusive, type SaleVat } from '../tax/vat.ts';
import { periodDates, periodOf } from '../vat-period.ts';

/*
  When the turnover of an invoice counts: on its delivery date, and for a line with a
  period spread over the days of that period, booked month by month.
*/

export type TurnoverSource = {
	invoiceDate: IsoDate;
	/** Turnover of lines without a period counts on this day; without one, the invoice date. */
	deliveryDate?: IsoDate;
	vat: readonly { kind: SaleVat; base: Cents }[];
	/** The lines that have a period of their own, with their amounts without VAT. */
	periods?: readonly (Period & { kind: SaleVat; amount: Cents })[];
};

export type Turnover = { date: IsoDate; kind: SaleVat; amount: Cents };

/**
 * Spreads an amount over the days of a period, in pieces that end with a month, on `cut`
 * or with the period, each dated on its last day. The pieces add up to the amount to the
 * cent: each is the difference between two roundings of the running total. An amount
 * below zero comes out as the mirror of the same amount above it.
 */
export function spread(
	amount: Cents,
	{ from, to }: Period,
	cut?: IsoDate
): { date: IsoDate; amount: Cents }[] {
	const days = daysBetween(from, to) + 1;
	const upTo = (date: IsoDate) =>
		Math.sign(amount) * Math.round((Math.abs(amount) * (daysBetween(from, date) + 1)) / days) + 0;
	const pieces: { date: IsoDate; amount: Cents }[] = [];
	let done = 0;
	let start = from;
	while (start <= to) {
		const month = periodDates(periodOf(start, 'month')).to;
		let end = month < to ? month : to;
		if (cut !== undefined && cut >= start && cut < end) end = cut;
		const total = upTo(end);
		pieces.push({ date: end, amount: total - done });
		done = total;
		// The day after `end`.
		start = new Date(Date.parse(end) + 86_400_000).toISOString().slice(0, 10);
	}
	return pieces;
}

/**
 * The turnover of an invoice, per day it counts on and kind of VAT, the oldest first. A
 * stretch of days that holds the invoice date is cut there, so that what was delivered
 * before the invoice and after it stay apart.
 */
export function turnoverOf(invoice: TurnoverSource): Turnover[] {
	const workDate = invoice.deliveryDate || invoice.invoiceDate;
	const sums = new Map<string, Turnover>();
	const add = (date: IsoDate, kind: SaleVat, amount: Cents) => {
		const key = `${date} ${kind}`;
		const sum = sums.get(key);
		if (sum) sum.amount += amount;
		else sums.set(key, { date, kind, amount });
	};
	const rest = new Map(invoice.vat.map((group) => [group.kind, group.base]));
	for (const line of invoice.periods ?? []) {
		rest.set(line.kind, (rest.get(line.kind) ?? 0) - line.amount);
		for (const { date, amount } of spread(line.amount, line, invoice.invoiceDate)) {
			add(date, line.kind, amount);
		}
	}
	for (const [kind, amount] of rest) add(workDate, kind, amount);
	return [...sums.values()]
		.filter((one) => one.amount !== 0)
		.sort((a, b) => a.date.localeCompare(b.date));
}

export type VatPart = { date: IsoDate; kind: SaleVat; base: Cents; amount: Cents };

/**
 * The VAT of an invoice per date it belongs to. Each line has a day of supply, the last
 * day of its period or the delivery date, and `dateOf` says which date goes with that day.
 * The VAT of a kind is rounded once over the invoice: each part is the difference between
 * the VAT on the running total and that of before, and the last takes what is left, so
 * that the parts add up to the VAT on the invoice.
 */
export function vatParts(
	invoice: Omit<TurnoverSource, 'vat'> & {
		vat: readonly { kind: SaleVat; percent: number; base: Cents; amount: Cents }[];
	},
	dateOf: (supplied: IsoDate) => IsoDate
): VatPart[] {
	const workDate = invoice.deliveryDate || invoice.invoiceDate;
	return invoice.vat.flatMap(({ kind, percent, base, amount }) => {
		const lines = (invoice.periods ?? []).filter((line) => line.kind === kind);
		const bases = new Map<IsoDate, Cents>();
		const add = (supplied: IsoDate, part: Cents) => {
			const date = dateOf(supplied);
			bases.set(date, (bases.get(date) ?? 0) + part);
		};
		for (const line of lines) add(line.to, line.amount);
		const rest = base - lines.reduce((sum, line) => sum + line.amount, 0);
		if (rest !== 0 || lines.length === 0) add(workDate, rest);
		let running = 0;
		let done = 0;
		const dates = [...bases.keys()].sort();
		return dates.map((date, index) => {
			const part = bases.get(date)!;
			running += part;
			const upTo = index === dates.length - 1 ? amount : vatOnExclusive(running, percent);
			const share = upTo - done;
			done = upTo;
			return { date, kind, base: part, amount: share };
		});
	});
}
