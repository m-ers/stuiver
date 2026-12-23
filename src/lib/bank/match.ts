import type { IsoDate } from '../dates.ts';
import type { Cents } from '../money.ts';

/*
  Which invoice or cost a movement on the bank may belong to. These are only suggestions:
  nothing is booked until the owner says so.
*/

export type Movement = { date: IsoDate; amount: Cents; name: string; description: string };

/** An invoice with something to pay or to pay back, or a payment that was entered by hand. */
export type InvoiceCandidate = {
	invoiceId: number;
	/** Set when this is a payment that is recorded already and not yet tied to the bank. */
	paymentId: number | null;
	number: string;
	clientName: string;
	/** What is open (above zero), what is owed back (below), or the amount of the payment. */
	amount: Cents;
	/** The invoice date, or the day of the payment. */
	date: IsoDate;
};

export type CostCandidate = {
	costId: number;
	supplier: string;
	description: string;
	total: Cents;
	date: IsoDate;
};

export type Reason = 'number' | 'amount' | 'name';

const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

const LEGAL = new Set([
	'bv',
	'vof',
	'nv',
	'the',
	'van',
	'der',
	'den',
	'het',
	'en',
	'de',
	'hr',
	'mw'
]);
const words = (text: string) =>
	text
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter((word) => word.length > 2 && !LEGAL.has(word));

/** Whether two names share a word that says something. */
export function namesAlike(a: string, b: string): boolean {
	const other = new Set(words(b));
	return words(a).some((word) => other.has(word));
}

/** Whether the description names an invoice: "2026-0001", "2026 0001" or "20260001". */
export function mentions(description: string, number: string): boolean {
	const [year, sequence] = number.split('-');
	if (!sequence) return false;
	return new RegExp(`(?<!\\d)${year}[ ./_-]?${sequence}(?!\\d)`).test(description);
}

const daysApart = (a: IsoDate, b: IsoDate) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

/** A payment entered by hand is taken to be this one when it was entered for about this day. */
const NEAR = 45;

export function matchInvoices<C extends InvoiceCandidate>(
	movement: Movement,
	candidates: readonly C[]
): (C & { reasons: Reason[] })[] {
	return candidates
		.map((candidate) => {
			const reasons: Reason[] = [];
			const text = `${movement.description} ${movement.name}`;
			if (mentions(text, candidate.number)) reasons.push('number');
			if (candidate.amount === movement.amount) reasons.push('amount');
			if (namesAlike(movement.name, candidate.clientName)) reasons.push('name');
			// A recorded payment is only the same one with the same amount, near this day.
			const possible =
				candidate.paymentId === null ||
				(candidate.amount === movement.amount && daysApart(candidate.date, movement.date) <= NEAR);
			const score =
				(reasons.includes('number') ? 8 : 0) +
				(reasons.includes('amount') ? 4 : 0) +
				(reasons.includes('name') ? 2 : 0) +
				(candidate.paymentId === null ? 0 : 1);
			return { candidate: { ...candidate, reasons }, score: possible ? score : 0 };
		})
		.filter((one) => one.score > 0)
		.sort((a, b) => b.score - a.score || b.candidate.date.localeCompare(a.candidate.date))
		.map((one) => one.candidate);
}

/** Costs of exactly this amount, the likeliest first. Money out has the amount of the cost. */
export function matchCosts(movement: Movement, costs: readonly CostCandidate[]): CostCandidate[] {
	const score = (cost: CostCandidate) =>
		(namesAlike(movement.name, cost.supplier) ? 0 : 1000) + daysApart(cost.date, movement.date);
	return costs
		.filter((cost) => cost.total === -movement.amount)
		.sort((a, b) => score(a) - score(b));
}
