import type { Cents } from '../money.ts';
import {
	certainCost,
	certainInvoice,
	daysApart,
	likelyCosts,
	likelyInvoices,
	matchCombination,
	matchCosts,
	type CostCandidate,
	type CostMatch,
	type InvoiceCandidate,
	type Movement
} from './match.ts';

/*
  What each movement most likely is, looked at together: an invoice or a cost that one
  movement pays is not proposed for the next. So three equal payments go to three equal
  invoices, and not all to the same one.
*/

export type Proposal =
	/** Certain when nothing else fits as well: those can be booked together. */
	| { kind: 'invoice'; invoice: InvoiceCandidate; certain: boolean }
	| { kind: 'invoices'; invoices: InvoiceCandidate[]; certain: false }
	| { kind: 'cost'; cost: CostCandidate; certain: boolean };

const keyOf = (one: InvoiceCandidate | CostCandidate) =>
	'costId' in one ? `c${one.costId}` : `i${one.invoiceId}/${one.paymentId}`;

const sameWay = (a: Cents, b: Cents) => Math.sign(a) === Math.sign(b);

/**
 * `invoices` have what is open above zero and what is owed back below it. `numbers` are
 * those of all invoices, also of the ones that are paid.
 */
export function propose(
	movements: readonly (Movement & { id: number })[],
	{
		invoices,
		costs,
		numbers
	}: {
		invoices: readonly InvoiceCandidate[];
		costs: readonly CostCandidate[];
		numbers: readonly string[];
	}
): Map<number, Proposal> {
	const proposals = new Map<number, Proposal>();
	const taken = new Set<string>();
	// The oldest first, as the invoices were paid.
	const inOrder = [...movements].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
	const invoicesFor = (movement: Movement) =>
		invoices.filter((one) => sameWay(one.amount, movement.amount) && !taken.has(keyOf(one)));
	const costsFor = (movement: Movement) =>
		matchCosts(
			movement,
			costs.filter((one) => !taken.has(keyOf(one)))
		);

	/** Whether another movement, of another day and without a proposal yet, fits it as well. */
	const contested = (movement: Movement, fits: (rival: Movement) => boolean) =>
		inOrder.some(
			(rival) =>
				rival.amount === movement.amount &&
				rival.date !== movement.date &&
				!proposals.has(rival.id) &&
				fits(rival)
		);
	/** Of two payments the first one is of the invoice, unless it came before the invoice did. */
	const invoiceContested = (movement: Movement, invoice: InvoiceCandidate) =>
		contested(movement, (rival) => {
			const other = certainInvoice(rival, invoicesFor(rival), numbers);
			if (!other || keyOf(other) !== keyOf(invoice)) return false;
			return invoice.paymentId === null
				? movement.date < invoice.date || rival.date < invoice.date
				: daysApart(rival.date, invoice.date) <= daysApart(movement.date, invoice.date);
		});
	/** A receipt is of the movement that is nearest to its day. */
	const costContested = (movement: Movement, cost: CostMatch) =>
		contested(movement, (rival) => {
			const other = certainCost(costsFor(rival));
			return other !== null && other.costId === cost.costId && other.days <= cost.days;
		});

	/** Looks at the movements that have no proposal yet. */
	function each(look: (movement: Movement) => Proposal | null) {
		for (const movement of inOrder) {
			if (proposals.has(movement.id)) continue;
			const proposal = look(movement);
			if (!proposal) continue;
			proposals.set(movement.id, proposal);
			const claimed =
				proposal.kind === 'invoices'
					? proposal.invoices
					: [proposal.kind === 'cost' ? proposal.cost : proposal.invoice];
			for (const one of claimed) {
				// Part of an invoice: another part can come with the next movement.
				if (proposal.kind === 'invoice' && proposal.invoice.amount !== movement.amount) continue;
				taken.add(keyOf(one));
			}
		}
	}

	// What is certain goes first, and of that what the description names: an invoice that is
	// named by one movement is not a choice for another any more.
	for (const needsNumber of [true, false]) {
		each((movement) => {
			const invoice = certainInvoice(movement, invoicesFor(movement), numbers);
			if (!invoice) return null;
			const named = invoice.reasons.includes('number');
			if (!named && (needsNumber || invoiceContested(movement, invoice))) return null;
			return { kind: 'invoice', invoice, certain: true };
		});
		each((movement) => {
			const cost = certainCost(costsFor(movement));
			if (!cost) return null;
			const named = cost.reasons.includes('number');
			if (!named && (needsNumber || costContested(movement, cost))) return null;
			return { kind: 'cost', cost, certain: true };
		});
	}
	each((movement) => {
		const left = invoicesFor(movement);
		const several = matchCombination(movement, left);
		if (several) return { kind: 'invoices', invoices: several, certain: false };
		const [invoice] = likelyInvoices(movement, left, numbers);
		if (invoice) return { kind: 'invoice', invoice, certain: false };
		const [cost] = likelyCosts(costsFor(movement));
		return cost ? { kind: 'cost', cost, certain: false } : null;
	});
	return proposals;
}
