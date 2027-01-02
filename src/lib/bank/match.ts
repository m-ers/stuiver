import type { IsoDate } from '../dates.ts';
import type { Cents } from '../money.ts';
import { periodDates, periodDueDate, type Period } from '../vat-period.ts';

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

/**
 * The filed VAT returns that came to exactly this amount, in whole euros, the one that was
 * due nearest to the movement first. Nobody pays a period before it is over.
 */
export function matchReturns<R extends Period & { amount: number }>(
	movement: Pick<Movement, 'date' | 'amount'>,
	returns: readonly R[]
): R[] {
	return returns
		.filter((one) => one.amount * 100 === -movement.amount && movement.date > periodDates(one).to)
		.sort(
			(a, b) =>
				daysApart(periodDueDate(a), movement.date) - daysApart(periodDueDate(b), movement.date)
		);
}

/** The movements that can have paid a cost, the likeliest first. */
export function linesForCost<M extends Movement>(
	cost: Pick<CostCandidate, 'supplier' | 'total' | 'date'>,
	movements: readonly M[]
): M[] {
	const score = (movement: M) =>
		(namesAlike(movement.name, cost.supplier) ? 0 : 1000) + daysApart(cost.date, movement.date);
	return movements
		.filter((movement) => movement.amount === -cost.total)
		.sort((a, b) => score(a) - score(b));
}

/** More steps than this and no combination is suggested: the owner then picks. */
const MOST_STEPS = 100_000;

/**
 * The smallest set of two or more candidates that adds up to the movement and holds all of
 * `needed`. Of sets of one size the oldest invoices come first.
 */
function addingUp<C extends InvoiceCandidate>(
	amount: Cents,
	candidates: readonly C[],
	needed: readonly string[]
): C[] | null {
	const sorted = [...candidates].sort(
		(a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number)
	);
	const target = Math.abs(amount);
	const chosen: C[] = [];
	let steps = 0;
	const search = (from: number, left: number, size: number): boolean => {
		if (chosen.length === size) {
			return left === 0 && needed.every((number) => chosen.some((one) => one.number === number));
		}
		for (let i = from; i < sorted.length && steps < MOST_STEPS; i++) {
			steps++;
			const next = sorted[i]!;
			if (Math.abs(next.amount) > left) continue;
			chosen.push(next);
			if (search(i + 1, left - Math.abs(next.amount), size)) return true;
			chosen.pop();
		}
		return false;
	};
	for (let size = 2; size <= sorted.length; size++) {
		if (search(0, target, size)) return chosen;
	}
	return null;
}

/**
 * The invoices a movement may pay together. All candidates have the sign of the movement.
 * Invoices the description names count first; otherwise those of one client with a name
 * like that of the movement. None when one invoice alone fits.
 */
export function matchCombination<C extends InvoiceCandidate>(
	movement: Movement,
	candidates: readonly C[]
): C[] | null {
	const possible = candidates.filter(
		(one) =>
			Math.sign(one.amount) === Math.sign(movement.amount) &&
			(one.paymentId === null || daysApart(one.date, movement.date) <= NEAR)
	);
	const text = `${movement.description} ${movement.name}`;
	const named = possible.filter((one) => mentions(text, one.number));
	const needed = [...new Set(named.map((one) => one.number))];
	if (needed.length > 1) {
		const found = addingUp(movement.amount, named, needed);
		if (found) return found;
	}
	const alone = possible.some(
		(one) =>
			one.amount === movement.amount &&
			(needed.includes(one.number) || namesAlike(movement.name, one.clientName))
	);
	if (alone) return null;
	const alike = possible.filter(
		(one) => needed.includes(one.number) || namesAlike(movement.name, one.clientName)
	);
	const clients = [...new Set(alike.map((one) => one.clientName))];
	const found = clients.flatMap((client) => {
		const set = addingUp(
			movement.amount,
			alike.filter((one) => one.clientName === client),
			needed
		);
		return set ? [set] : [];
	});
	return found.sort((a, b) => a.length - b.length)[0] ?? null;
}
