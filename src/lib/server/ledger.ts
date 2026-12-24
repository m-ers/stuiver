import type Database from 'better-sqlite3';
import type { IsoDate } from '../dates.ts';
import { accountBalances, type AccountBalance, type Period } from '../ledger/balances.ts';
import {
	deriveBookings,
	type Booking,
	type LedgerBankLine,
	type LedgerInvoice
} from '../ledger/bookings.ts';
import type { Cents } from '../money.ts';
import type { SaleVat } from '../tax/vat.ts';
import { getOpening } from './bank.ts';
import { listCosts } from './costs.ts';

type InvoiceRow = {
	id: number;
	number: string;
	client_name: string;
	invoice_date: IsoDate;
	total: Cents;
};

type PaymentRow = { invoice_id: number; id: number; paidOn: IsoDate; amount: Cents };

type VatRow = { invoice_id: number; kind: SaleVat; base: Cents; amount: Cents };

/** The issued invoices and credit notes, with their amounts as they were stored. */
function ledgerInvoices(db: Database.Database): LedgerInvoice[] {
	const rows = db
		.prepare(
			`SELECT id, number, json_extract(buyer, '$.name') AS client_name, invoice_date, total
			 FROM invoice WHERE status = 'issued'`
		)
		.all() as InvoiceRow[];
	const vat = new Map<number, VatRow[]>();
	for (const row of db
		.prepare('SELECT invoice_id, kind, base, amount FROM invoice_vat ORDER BY invoice_id, kind')
		.all() as VatRow[]) {
		vat.set(row.invoice_id, [...(vat.get(row.invoice_id) ?? []), row]);
	}
	const payments = new Map<number, PaymentRow[]>();
	// A payment that is tied to the bank counts on the day of the bank, also when it was
	// entered by hand with another date: otherwise the bank of the books could miss it,
	// for example behind the opening balance.
	for (const row of db
		.prepare(
			`SELECT p.invoice_id, p.id, COALESCE(l.booked_on, p.paid_on) AS paidOn, p.amount
			 FROM payment p
			 LEFT JOIN bank_payment b ON b.payment_id = p.id
			 LEFT JOIN bank_line l ON l.id = b.line_id
			 ORDER BY paidOn, p.id`
		)
		.all() as PaymentRow[]) {
		payments.set(row.invoice_id, [...(payments.get(row.invoice_id) ?? []), row]);
	}
	return rows.map((row) => ({
		id: row.id,
		number: row.number,
		clientName: row.client_name,
		invoiceDate: row.invoice_date,
		total: row.total,
		vat: (vat.get(row.id) ?? []).map(({ kind, base, amount }) => ({ kind, base, amount })),
		payments: (payments.get(row.id) ?? []).map(({ id, paidOn, amount }) => ({
			id,
			paidOn,
			amount
		}))
	}));
}

function ledgerBankLines(db: Database.Database): LedgerBankLine[] {
	return db
		.prepare(
			`SELECT id, booked_on AS date, amount, kind, name AS party, description FROM bank_line
			 WHERE kind IN ('cost', 'vat', 'private')`
		)
		.all() as LedgerBankLine[];
}

/**
 * The bookings of invoices, costs and the bank, the oldest first. Depreciation is worked
 * out up to `today`.
 */
export function readBookings(db: Database.Database, today?: IsoDate): Booking[] {
	// In one transaction, so that everything is read as of the same moment.
	return db.transaction(() => {
		const lines = ledgerBankLines(db);
		const byBank = new Set(
			db
				.prepare('SELECT cost_id FROM bank_line WHERE cost_id IS NOT NULL')
				.pluck()
				.all() as number[]
		);
		return deriveBookings(
			ledgerInvoices(db),
			listCosts(db).map((cost) => ({ ...cost, byBank: byBank.has(cost.id) })),
			today,
			{ lines, opening: getOpening(db) }
		);
	})();
}

/** The balance of every account over a period. */
export function readBalances(
	db: Database.Database,
	period: Period,
	today?: IsoDate
): AccountBalance[] {
	return accountBalances(readBookings(db, today), period);
}
