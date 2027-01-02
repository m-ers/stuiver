import { daysBetween, type IsoDate } from '../dates.ts';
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
	/** The rest is of an invoice of a supplier. Its number: */
	number?: string;
	/** The day it was paid, or has to be paid by. */
	until?: IsoDate;
	/** Whether it is still to be paid. */
	open?: boolean;
};

export type Reason = 'number' | 'amount' | 'name';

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
/** Words that many businesses have in their name, so they do not say which one it is. */
const COMMON = new Set([
	'bakkerij',
	'com',
	'groep',
	'holding',
	'nederland',
	'restaurant',
	'stichting',
	'studio',
	'zakelijk',
	'zonen'
]);
const allWords = (text: string) =>
	text
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter((word) => word.length > 1 && !LEGAL.has(word));
/** The words that tell a name from others. A common word only counts when there is no other. */
function words(text: string): string[] {
	const long = allWords(text).filter((word) => word.length > 2);
	const telling = long.filter((word) => !COMMON.has(word));
	return telling.length > 0 ? telling : long;
}

/** Whether the name on the bank shares a word that says something with a name of a contact. */
export function namesAlike(onBank: string, contact: string): boolean {
	// Two letters say too little, unless they are the whole name, such as "NS".
	const [only, ...more] = allWords(contact);
	if (only?.length === 2 && more.length === 0) return allWords(onBank).includes(only);
	const other = new Set(words(contact));
	return words(onBank).some((word) => other.has(word));
}

/**
 * Whether two names are the same but for words that one of them leaves out. A shared word is
 * enough to propose something, not to be certain: shops of one town often have its name.
 */
function sameName(onBank: string, contact: string): boolean {
	if (!namesAlike(onBank, contact)) return false;
	const [fewer, more] = [words(onBank), words(contact)].sort((a, b) => a.length - b.length);
	return fewer!.every((word) => more!.includes(word));
}

/** What looks like the number of an invoice: "factuurnr. 188", "factuur F-188", "2026-0001". */
const ANY_NUMBER =
	/\b(?:factuur|fact|inv)[a-z]*[^a-z0-9]*(?:[a-z]{1,3}[^a-z0-9]?)?\d|(?<!\d)20\d\d[ ./_-]?\d{4}(?!\d)/i;

/** Whether the description names an invoice: "2026-0001", "2026 0001" or "20260001". */
export function mentions(description: string, number: string): boolean {
	const [year, sequence] = number.split('-');
	if (!sequence) return false;
	return new RegExp(`(?<!\\d)${year}[ ./_-]?${sequence}(?!\\d)`).test(description);
}

/** Whether the description names the invoice of a supplier, however its signs were typed. */
function mentionsSupplierNumber(description: string, number = ''): boolean {
	const parts = number.toLowerCase().match(/[a-z0-9]+/g) ?? [];
	// A short number, or one without a digit, can stand in a description by chance.
	if (parts.join('').length < 4 || !/\d/.test(number)) return false;
	return new RegExp(`(?<![a-z0-9])${parts.join('[^a-z0-9]?')}(?![a-z0-9])`).test(
		description.toLowerCase()
	);
}

export const daysApart = (a: IsoDate, b: IsoDate) => Math.abs(daysBetween(a, b));

/** A payment entered by hand is taken to be this one when it was entered for about this day. */
const NEAR = 45;
/** How many days an invoice or receipt may be dated after the day it was paid. */
const AHEAD = 3;
/** How far a receipt may be from the day it was paid, or a payment from the day it was due. */
const ABOUT = 10;

/** Whether something is dated so long after a movement that the movement did not pay it. */
const tooLate = (date: IsoDate, movement: Movement) => daysBetween(movement.date, date) > AHEAD;

/** How many days a movement is from the time a cost was paid in. */
function daysFrom({ date, until = date }: CostCandidate, day: IsoDate): number {
	if (day >= date && day <= until) return 0;
	return Math.min(daysApart(date, day), daysApart(until, day));
}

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
				// A payment typed for about this day is this one; an older one comes after what is open.
				(candidate.paymentId === null
					? 0
					: daysApart(candidate.date, movement.date) <= ABOUT
						? 1
						: -1);
			// Nobody pays an invoice that is not there yet, unless its number says so.
			const early =
				candidate.paymentId === null &&
				!reasons.includes('number') &&
				tooLate(candidate.date, movement);
			return { candidate: { ...candidate, reasons }, score: possible ? score : 0, early };
		})
		.filter((one) => one.score > 0)
		.sort(
			(a, b) =>
				Number(a.early) - Number(b.early) ||
				b.score - a.score ||
				// Of equal payments the one nearest to this day, of equal invoices the oldest.
				(a.candidate.paymentId === null
					? a.candidate.date.localeCompare(b.candidate.date)
					: daysApart(a.candidate.date, movement.date) - daysApart(b.candidate.date, movement.date))
		)
		.map((one) => one.candidate);
}

/**
 * The invoices there is a good reason for: those the description names, or else those with
 * this amount of a client with a name like this. `numbers` are those of all invoices: a
 * description that names one that is not among the candidates is not about another one.
 */
export function likelyInvoices<C extends InvoiceCandidate>(
	movement: Movement,
	candidates: readonly C[],
	numbers: readonly string[]
): (C & { reasons: Reason[] })[] {
	const found = matchInvoices(movement, candidates);
	const named = found.filter((one) => one.reasons.includes('number'));
	if (named.length > 0) return named;
	const alike = found.filter(
		(one) =>
			one.reasons.includes('amount') &&
			one.reasons.includes('name') &&
			(one.paymentId !== null || !tooLate(one.date, movement))
	);
	const text = `${movement.description} ${movement.name}`;
	return alike.length > 0 && numbers.some((number) => mentions(text, number)) ? [] : alike;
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

/** The one invoice a movement surely pays in full, if there is one: no other fits as well. */
export function certainInvoice<C extends InvoiceCandidate>(
	movement: Movement,
	candidates: readonly C[],
	numbers: readonly string[]
): (C & { reasons: Reason[] }) | null {
	const [one, ...more] = likelyInvoices(movement, candidates, numbers);
	if (!one || more.length > 0 || !one.reasons.includes('amount')) return null;
	const sure =
		one.reasons.includes('number') ||
		(sameName(movement.name, one.clientName) &&
			// It names another one, such as one of the bookkeeping before this one.
			!ANY_NUMBER.test(movement.description) &&
			(one.paymentId === null || daysApart(one.date, movement.date) <= ABOUT));
	return sure ? one : null;
}

export type CostMatch = CostCandidate & {
	reasons: ('number' | 'name')[];
	/** Whether the name is the same, and does not just share a word. */
	sameName: boolean;
	/** How many days the movement is from the time it was to be paid in. */
	days: number;
	/** Dated so long after the movement that it cannot be this one. */
	late: boolean;
};
const weight = ({ reasons }: CostMatch) =>
	(reasons.includes('number') ? 2 : 0) + (reasons.includes('name') ? 1 : 0);
const isNear = (cost: CostMatch) => !cost.late && cost.days <= ABOUT;

/** Costs of exactly this amount, the likeliest first. Money out has the amount of the cost. */
export function matchCosts(movement: Movement, costs: readonly CostCandidate[]): CostMatch[] {
	return costs
		.filter((cost) => cost.total === -movement.amount)
		.map((cost): CostMatch => {
			const reasons: CostMatch['reasons'] = [];
			if (mentionsSupplierNumber(movement.description, cost.number)) reasons.push('number');
			if (namesAlike(movement.name, cost.supplier)) reasons.push('name');
			return {
				...cost,
				reasons,
				sameName: sameName(movement.name, cost.supplier),
				days: daysFrom(cost, movement.date),
				late: tooLate(cost.date, movement)
			};
		})
		.sort((a, b) => weight(b) - weight(a) || a.days - b.days || a.date.localeCompare(b.date));
}

/**
 * The matches there is a good reason for: the number or the name fits, or it is the only
 * one of about this day.
 */
export function likelyCosts(found: readonly CostMatch[]): CostMatch[] {
	const named = found.filter((one) => one.reasons.includes('number'));
	if (named.length > 0) return named;
	const alike = found.filter((one) => one.reasons.includes('name') && !one.late);
	if (alike.length > 0) return alike;
	const near = found.filter(isNear);
	return near.length === 1 ? near : [];
}

/** The one cost a movement surely paid, if there is one: no other fits as well. */
export function certainCost(found: readonly CostMatch[]): CostMatch | null {
	const named = found.filter((one) => one.reasons.includes('number'));
	if (named.length > 0) return named.length === 1 ? named[0]! : null;
	// An older invoice of the supplier that is still to be paid may be meant as well.
	const fits = found.filter(
		(one) => one.reasons.includes('name') && !one.late && (isNear(one) || one.open)
	);
	const [one] = fits;
	return one && fits.length === 1 && isNear(one) && one.sameName ? one : null;
}

/** The movements there is a good reason for to have paid a cost, the likeliest first. */
export function linesForCost<M extends Movement>(
	cost: CostCandidate,
	movements: readonly M[]
): M[] {
	const found = movements.flatMap((movement) =>
		matchCosts(movement, [cost]).map((match) => ({ movement, match }))
	);
	const near = found.filter(({ match }) => isNear(match));
	return found
		.filter(
			({ match }) =>
				match.reasons.includes('number') ||
				(match.reasons.includes('name') && !match.late) ||
				(near.length === 1 && isNear(match))
		)
		.sort((a, b) => weight(b.match) - weight(a.match) || a.match.days - b.match.days)
		.map(({ movement }) => movement);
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
	const text = `${movement.description} ${movement.name}`;
	const possible = candidates.filter(
		(one) =>
			Math.sign(one.amount) === Math.sign(movement.amount) &&
			(one.paymentId === null
				? !tooLate(one.date, movement) || mentions(text, one.number)
				: daysApart(one.date, movement.date) <= NEAR)
	);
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
