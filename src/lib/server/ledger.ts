import type Database from 'better-sqlite3';
import type { IsoDate } from '../dates.ts';
import { accountBalances, type AccountBalance, type Period } from '../ledger/balances.ts';
import { deriveBookings, type Booking, type LedgerInvoice } from '../ledger/bookings.ts';
import type { Cents } from '../money.ts';
import type { SaleVat } from '../tax/vat.ts';
import { listCosts } from './costs.ts';

type InvoiceRow = {
	id: number;
	number: string;
	client_name: string;
	invoice_date: IsoDate;
	total: Cents;
	paid_on: IsoDate | null;
	paid_amount: Cents | null;
};

type VatRow = { invoice_id: number; kind: SaleVat; base: Cents; amount: Cents };

/** The issued invoices and credit notes, with their amounts as they were stored. */
function ledgerInvoices(db: Database.Database): LedgerInvoice[] {
	const rows = db
		.prepare(
			`SELECT id, number, json_extract(buyer, '$.name') AS client_name, invoice_date, total,
				paid_on, paid_amount
			 FROM invoice WHERE status = 'issued'`
		)
		.all() as InvoiceRow[];
	const vat = new Map<number, VatRow[]>();
	for (const row of db
		.prepare('SELECT invoice_id, kind, base, amount FROM invoice_vat ORDER BY invoice_id, kind')
		.all() as VatRow[]) {
		vat.set(row.invoice_id, [...(vat.get(row.invoice_id) ?? []), row]);
	}
	return rows.map((row) => ({
		id: row.id,
		number: row.number,
		clientName: row.client_name,
		invoiceDate: row.invoice_date,
		total: row.total,
		vat: (vat.get(row.id) ?? []).map(({ kind, base, amount }) => ({ kind, base, amount })),
		paidOn: row.paid_on,
		paidAmount: row.paid_amount ?? 0
	}));
}

/**
 * The bookings of all issued invoices and all costs, the oldest first. Depreciation is
 * worked out up to `today`.
 */
export function readBookings(db: Database.Database, today?: IsoDate): Booking[] {
	// In one transaction, so that invoices and costs are read as of the same moment.
	return db.transaction(() => deriveBookings(ledgerInvoices(db), listCosts(db), today))();
}

/** The balance of every account over a period. */
export function readBalances(
	db: Database.Database,
	period: Period,
	today?: IsoDate
): AccountBalance[] {
	return accountBalances(readBookings(db, today), period);
}
