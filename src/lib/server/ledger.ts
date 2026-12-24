import type Database from 'better-sqlite3';
import { accountLabel } from '../bank/account.ts';
import { amountOf } from '../invoice.ts';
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
import { listAccounts, mainAccount } from './bank-accounts.ts';
import { listCosts } from './costs.ts';

type InvoiceRow = {
	id: number;
	number: string;
	client_id: number;
	client_name: string;
	invoice_date: IsoDate;
	delivery_date: IsoDate;
	total: Cents;
};

type PaymentRow = {
	invoice_id: number;
	id: number;
	paidOn: IsoDate;
	amount: Cents;
	bank: number | null;
};

type PeriodRow = {
	invoice_id: number;
	kind: SaleVat;
	quantity: number;
	unitPrice: Cents;
	from: IsoDate;
	to: IsoDate;
};

type VatRow = {
	invoice_id: number;
	kind: SaleVat;
	percent: number;
	base: Cents;
	amount: Cents;
};

/** The issued invoices and credit notes, with their amounts as they were stored. */
export function ledgerInvoices(db: Database.Database): (LedgerInvoice & { clientId: number })[] {
	const rows = db
		.prepare(
			`SELECT id, number, client_id, json_extract(buyer, '$.name') AS client_name, invoice_date, delivery_date,
				total
			 FROM invoice WHERE status = 'issued'`
		)
		.all() as InvoiceRow[];
	const vat = new Map<number, VatRow[]>();
	for (const row of db
		.prepare(
			'SELECT invoice_id, kind, percent, base, amount FROM invoice_vat ORDER BY invoice_id, kind'
		)
		.all() as VatRow[]) {
		vat.set(row.invoice_id, [...(vat.get(row.invoice_id) ?? []), row]);
	}
	const periods = new Map<number, NonNullable<LedgerInvoice['periods']>[number][]>();
	for (const row of db
		.prepare(
			`SELECT invoice_id, vat AS kind, quantity, unit_price AS unitPrice, period_from AS "from",
				period_to AS "to"
			 FROM invoice_line WHERE period_from <> '' ORDER BY invoice_id, position`
		)
		.all() as PeriodRow[]) {
		const { invoice_id, kind, from, to } = row;
		const line = { kind, from, to, amount: amountOf(row) };
		periods.set(invoice_id, [...(periods.get(invoice_id) ?? []), line]);
	}
	const payments = new Map<number, PaymentRow[]>();
	// A payment that is tied to the bank counts on the day of the bank, also when it was
	// entered by hand with another date: otherwise the bank of the books could miss it,
	// for example behind the opening balance.
	for (const row of db
		.prepare(
			`SELECT p.invoice_id, p.id, COALESCE(l.booked_on, p.paid_on) AS paidOn, p.amount,
				a.id AS bank
			 FROM payment p
			 LEFT JOIN bank_payment b ON b.payment_id = p.id
			 LEFT JOIN bank_line l ON l.id = b.line_id
			 LEFT JOIN bank_account a ON a.iban = l.iban
			 ORDER BY paidOn, p.id`
		)
		.all() as PaymentRow[]) {
		payments.set(row.invoice_id, [...(payments.get(row.invoice_id) ?? []), row]);
	}
	return rows.map((row) => ({
		id: row.id,
		number: row.number,
		clientId: row.client_id,
		clientName: row.client_name,
		invoiceDate: row.invoice_date,
		deliveryDate: row.delivery_date,
		total: row.total,
		periods: periods.get(row.id) ?? [],
		vat: (vat.get(row.id) ?? []).map(({ kind, percent, base, amount }) => ({
			kind,
			percent,
			base,
			amount
		})),
		payments: (payments.get(row.id) ?? []).map(({ id, paidOn, amount, bank }) => ({
			id,
			paidOn,
			amount,
			...(bank !== null && { bank })
		}))
	}));
}

function ledgerBankLines(db: Database.Database): LedgerBankLine[] {
	return db
		.prepare(
			`SELECT l.id, l.booked_on AS date, l.amount, l.kind, l.name AS party, l.description,
				a.id AS bank, l.transfer_account_id AS other
			 FROM bank_line l JOIN bank_account a ON a.iban = l.iban
			 WHERE l.kind IN ('cost', 'vat', 'private', 'transfer')`
		)
		.all() as LedgerBankLine[];
}

function ledgerAccounts(db: Database.Database) {
	const accounts = listAccounts(db);
	return accounts.map(({ id, iban, name, opening }) => ({
		id,
		opening,
		...(accounts.length > 1 && { label: accountLabel({ name, iban }, '') })
	}));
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
			{ lines, accounts: ledgerAccounts(db), main: mainAccount(db) }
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
