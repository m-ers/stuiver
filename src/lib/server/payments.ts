import type Database from 'better-sqlite3';
import { isIsoDate, type IsoDate } from '../dates.ts';
import { openAmount, owedBack, paymentsSeen, type Over } from '../invoice.ts';
import type { Cents } from '../money.ts';
import { getInvoice, standingOf } from './invoices.ts';

export type PaymentResult =
	| { ok: true; id: number }
	| { ok: false; reason: 'not-payable' | 'changed-meanwhile' | 'more-than-owed' }
	/** Recorded only when asked again with `confirm` as `confirmed`. */
	| { ok: false; reason: 'more-than-open'; over: Over; confirm: string };

/**
 * Records money that moved for an issued invoice: above zero what the client paid, below
 * zero what was paid back. Not for credit notes: their money is that of the invoice.
 *
 * What is received is taken as it came in, also when it is more than was asked: it is in
 * the bank. So a payment that was removed can always be entered again. Paying back is only
 * possible up to what the client has paid too much.
 *
 * With `seen` (see paymentsSeen), the payment is only recorded when the payments are still
 * what the screen showed, so that one payment is not entered twice.
 *
 * With `confirmed`, as for a payment typed by hand, more than is open is only recorded when
 * that says the owner saw by how much: '' at first, then the `confirm` of the refusal.
 */
export function addPayment(
	db: Database.Database,
	invoiceId: number,
	payment: { paidOn: IsoDate; amount: Cents },
	options: { seen?: string; confirmed?: string } = {}
): PaymentResult {
	const { paidOn, amount } = payment;
	if (!isIsoDate(paidOn)) throw new RangeError(`Not a date: ${paidOn}`);
	if (!Number.isSafeInteger(amount) || amount === 0) {
		throw new RangeError(`Not an amount of a payment: ${amount}`);
	}
	return db
		.transaction((): PaymentResult => {
			const invoice = getInvoice(db, invoiceId);
			if (!invoice || invoice.status !== 'issued' || invoice.creditFor) {
				return { ok: false, reason: 'not-payable' };
			}
			if (options.seen !== undefined && options.seen !== paymentsSeen(invoice.payments)) {
				return { ok: false, reason: 'changed-meanwhile' };
			}
			if (amount < 0 && -amount > owedBack(standingOf(invoice))) {
				return { ok: false, reason: 'more-than-owed' };
			}
			const standing = standingOf(invoice);
			const open = openAmount(standing);
			if (options.confirmed !== undefined && amount > 0 && amount > open) {
				const confirm = `${invoiceId}:${amount - open}`;
				if (options.confirmed !== confirm) {
					const owed = owedBack(standing);
					const over = { number: invoice.number!, open, amount, ...(owed > 0 && { owed }) };
					return { ok: false, reason: 'more-than-open', over, confirm };
				}
			}
			const result = db
				.prepare(
					'INSERT INTO payment (invoice_id, paid_on, amount, created_at) VALUES (?, ?, ?, ?)'
				)
				.run(invoiceId, paidOn, amount, new Date().toISOString());
			return { ok: true, id: Number(result.lastInsertRowid) };
		})
		.immediate();
}

/** Removes a payment of an invoice that was entered by mistake. */
export function removePayment(
	db: Database.Database,
	invoiceId: number,
	paymentId: number
): boolean {
	const result = db
		.prepare('DELETE FROM payment WHERE id = ? AND invoice_id = ?')
		.run(paymentId, invoiceId);
	return result.changes === 1;
}
