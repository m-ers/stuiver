import type { InvoiceCandidate } from '../bank/match.ts';
import type { Part } from './bank.ts';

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
