import type Database from 'better-sqlite3';
import { burdenOf, type Cost } from '../cost.ts';
import { daysBetween, yearOf, type IsoDate } from '../dates.ts';
import { invoiceState, openAmount, type InvoiceSummary } from '../invoice.ts';
import { turnoverOf } from '../ledger/turnover.ts';
import type { Cents } from '../money.ts';
import { ledgerInvoices } from './ledger.ts';

/** The costs of each supplier. */
export function costsByContact(costs: readonly Cost[]): Map<number, Cost[]> {
	const all = new Map<number, Cost[]>();
	for (const cost of costs) {
		if (cost.contactId === undefined) continue;
		const own = all.get(cost.contactId);
		if (own) own.push(cost);
		else all.set(cost.contactId, [cost]);
	}
	return all;
}

/**
 * What a year's costs came to for the business, by their date: without the VAT that is
 * deducted, as turnover is counted without the VAT that is charged.
 */
export const costsOfYear = (costs: readonly Cost[], year: number): Cents =>
	costs.filter((cost) => yearOf(cost.date) === year).reduce((sum, cost) => sum + burdenOf(cost), 0);

/** What a client still has to pay, and the part of it that is late. */
export type Owing = { open: Cents; late: Cents };

/**
 * The turnover of a year per client, without VAT, counted as the year overview does: by
 * the delivery date, or the invoice date without one, and spread over the periods of
 * lines that have one. Credit notes take it back.
 */
export function revenueByClient(db: Database.Database, year: number): Map<number, Cents> {
	const all = new Map<number, Cents>();
	for (const invoice of ledgerInvoices(db)) {
		for (const { date, amount } of turnoverOf(invoice)) {
			if (yearOf(date) === year) {
				all.set(invoice.clientId, (all.get(invoice.clientId) ?? 0) + amount);
			}
		}
	}
	return all;
}

export function owingByClient(
	invoices: readonly InvoiceSummary[],
	today: IsoDate
): Map<number, Owing> {
	const all = new Map<number, Owing>();
	for (const invoice of invoices) {
		const open = openAmount(invoice);
		if (open === 0) continue;
		const owing = all.get(invoice.clientId) ?? { open: 0, late: 0 };
		owing.open += open;
		if (invoiceState(invoice, today) === 'late') owing.late += open;
		all.set(invoice.clientId, owing);
	}
	return all;
}

/**
 * The days a client usually takes to pay: the middle one of the days from the invoice date
 * to the last payment, over the invoices that were paid in full. Null without any.
 */
export function usualDaysToPay(db: Database.Database, clientId: number): number | null {
	const rows = db
		.prepare(
			`SELECT i.invoice_date AS invoiced, MAX(p.paid_on) AS paid
			 FROM invoice i JOIN payment p ON p.invoice_id = i.id
			 WHERE i.client_id = ? AND i.status = 'issued' AND i.total > 0
			 GROUP BY i.id HAVING SUM(p.amount) >= i.total`
		)
		.all(clientId) as { invoiced: IsoDate; paid: IsoDate }[];
	const days = rows
		.map((row) => Math.max(0, daysBetween(row.invoiced, row.paid)))
		.sort((a, b) => a - b);
	if (days.length === 0) return null;
	const middle = Math.floor(days.length / 2);
	return days.length % 2 ? days[middle]! : Math.round((days[middle - 1]! + days[middle]!) / 2);
}
