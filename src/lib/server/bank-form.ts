import type { InvoiceCandidate } from '../bank/match.ts';
import { periodKey } from '../vat-period.ts';
import type { Choice, LineProposal, Part } from './bank.ts';

/** The list after something was said of a movement, at the place where that one stood. */
export const listAfter = (lineId: number, done: 'saved' | 'undone' = 'saved') =>
	`/bank?done=${done}&line=${lineId}#here`;

/** The value of the button that books what is proposed: "invoice:12", "recorded:5", "cost:3",
 * "vat:2026-4". */
export function choiceValue(proposal: LineProposal | undefined): string | null {
	if (proposal?.kind === 'cost') return `cost:${proposal.cost.costId}`;
	if (proposal?.kind === 'vat') return `vat:${periodKey(proposal.period)}`;
	if (proposal?.kind !== 'invoice') return null;
	const { invoiceId, paymentId } = proposal.invoice;
	return paymentId === null ? `invoice:${invoiceId}` : `recorded:${paymentId}`;
}

/**
 * Reads the ticks of several movements, each with what it was proposed to be, as
 * "7=invoice:12". So only what was on the screen is booked, also when something changed.
 */
export function choicesFrom(values: readonly unknown[]): Map<number, Choice> {
	const choices = new Map<number, Choice>();
	for (const value of values) {
		const [, line, kind, given] =
			/^([1-9]\d{0,14})=(invoice|recorded|cost):([1-9]\d{0,14})$/.exec(String(value)) ?? [];
		if (!line) continue;
		const id = Number(given);
		choices.set(
			Number(line),
			kind === 'invoice'
				? { kind, invoiceId: id }
				: kind === 'recorded'
					? { kind, paymentId: id }
					: { kind: 'cost', costId: id }
		);
	}
	return choices;
}

/*
  How the parts of a divided movement travel through a form: "i12" is a new payment of
  invoice 12, "p5" the payment 5 that was entered by hand.
*/

export const partKey = (one: InvoiceCandidate) =>
	one.paymentId === null ? `i${one.invoiceId}` : `p${one.paymentId}`;

/** A part of a key and, for a new payment, its amount in cents. */
export function partFrom(key: string, amount: number | null): Part | null {
	const [, kind, id] = /^([ip])([1-9]\d{0,14})$/.exec(key) ?? [];
	if (kind === 'p') return { paymentId: Number(id) };
	return kind === 'i' && amount !== null ? { invoiceId: Number(id), amount } : null;
}

/** The parts written in one value, as "i12=121000;p5". */
export function partsFrom(value: string): Part[] | null {
	const parts = value.split(';').map((one) => {
		const [key = '', amount] = one.split('=');
		return partFrom(key, amount === undefined ? null : Number(amount));
	});
	return parts.every((part) => part !== null) ? parts : null;
}

export const partsValue = (parts: readonly InvoiceCandidate[]) =>
	parts
		.map((one) => (one.paymentId === null ? `${partKey(one)}=${one.amount}` : partKey(one)))
		.join(';');
