import type Database from 'better-sqlite3';
import {
	MAX_RECEIPT_BYTES,
	receiptTypeOf,
	type Cost,
	type CostCategory,
	type CostDetails,
	type CostVat,
	type KnownSupplier,
	type PaidWith,
	type ReceiptType
} from '../cost.ts';
import type { IsoDate } from '../dates.ts';

type CostRow = {
	id: number;
	cost_date: IsoDate;
	supplier: string;
	description: string;
	category: CostCategory;
	total: number;
	vat_kind: CostVat;
	vat_amount: number;
	deductible_vat: number;
	paid_with: PaidWith;
	useful_years: number | null;
	residual_value: number;
	kind: 'receipt' | 'invoice';
	invoice_number: string;
	due_date: IsoDate | null;
	paid_date: IsoDate | null;
	line_id: number | null;
	receipt_name: string | null;
	receipt_type: ReceiptType | null;
	receipt_size: number | null;
};

// The receipt itself is left out: lists and screens only need to know that there is one.
const SELECT = `SELECT c.id, c.cost_date, c.supplier, c.description, c.category, c.total,
		c.vat_kind, c.vat_amount, c.deductible_vat,
		CASE WHEN l.id IS NULL THEN c.paid_with ELSE 'business' END AS paid_with,
		c.useful_years, c.residual_value, c.kind, c.invoice_number, c.due_date,
		COALESCE(l.booked_on, c.paid_date) AS paid_date, l.id AS line_id,
		r.name AS receipt_name, r.type AS receipt_type, r.size AS receipt_size
	FROM cost c LEFT JOIN cost_receipt r ON r.cost_id = c.id
	LEFT JOIN bank_line l ON l.cost_id = c.id`;

const toCost = (row: CostRow): Cost => ({
	id: row.id,
	date: row.cost_date,
	supplier: row.supplier,
	description: row.description,
	category: row.category,
	total: row.total,
	vat: row.vat_kind,
	vatAmount: row.vat_amount,
	deductibleVat: row.deductible_vat,
	paidWith: row.paid_with,
	...(row.useful_years !== null && {
		depreciation: { years: row.useful_years, residualValue: row.residual_value }
	}),
	...(row.kind === 'invoice' && {
		invoice: { number: row.invoice_number, dueDate: row.due_date!, paidDate: row.paid_date }
	}),
	...(row.line_id !== null && { bankLineId: row.line_id }),
	receipt:
		row.receipt_name === null
			? null
			: { name: row.receipt_name, type: row.receipt_type!, size: row.receipt_size! }
});

/** All costs, the newest first. */
export function listCosts(db: Database.Database): Cost[] {
	const rows = db.prepare(`${SELECT} ORDER BY c.cost_date DESC, c.id DESC`).all() as CostRow[];
	return rows.map(toCost);
}

export function getCost(db: Database.Database, id: number): Cost | undefined {
	const row = db.prepare(`${SELECT} WHERE c.id = ?`).get(id) as CostRow | undefined;
	return row && toCost(row);
}

/**
 * The suppliers that were used before, the most used first, each with what their last cost
 * had: to pick from, and to fill the form in with.
 */
export function listSuppliers(db: Database.Database): KnownSupplier[] {
	return db
		.prepare(
			`SELECT supplier AS name, cost_date AS date, category, vat_kind AS vat
			 FROM (
				SELECT supplier, cost_date, category, vat_kind,
					ROW_NUMBER() OVER (
						PARTITION BY supplier COLLATE NOCASE ORDER BY cost_date DESC, id DESC
					) AS place,
					COUNT(*) OVER (PARTITION BY supplier COLLATE NOCASE) AS uses
				FROM cost
			 )
			 WHERE place = 1 ORDER BY uses DESC, date DESC LIMIT 200`
		)
		.all() as KnownSupplier[];
}

export type NewReceipt = { name: string; type: ReceiptType; content: Buffer };

/**
 * Checks a file that came in as a receipt. Gives the receipt to keep, null when no file
 * was sent, or the reason it cannot be kept.
 */
export async function readReceipt(
	file: FormDataEntryValue | null
): Promise<NewReceipt | null | 'too-large' | 'wrong-type'> {
	if (!(file instanceof File) || file.size === 0) return null;
	if (file.size > MAX_RECEIPT_BYTES) return 'too-large';
	const content = Buffer.from(await file.arrayBuffer());
	const type = receiptTypeOf(content);
	if (!type) return 'wrong-type';
	// Only the last part of the name, without anything that could steer a path or a header.
	const name =
		(file.name.split(/[\\/]/).pop() ?? '')
			.replace(/[\u0000-\u001f\u007f"]/g, '')
			.trim()
			.slice(0, 120) || 'bon';
	return { name, type, content };
}

const columns = (cost: CostDetails) => ({
	date: cost.date,
	supplier: cost.supplier,
	description: cost.description,
	category: cost.category,
	total: cost.total,
	vat: cost.vat,
	vatAmount: cost.vatAmount,
	deductibleVat: cost.deductibleVat,
	paidWith: cost.paidWith,
	usefulYears: cost.depreciation?.years ?? null,
	residualValue: cost.depreciation?.residualValue ?? 0,
	kind: cost.invoice ? 'invoice' : 'receipt',
	invoiceNumber: cost.invoice?.number ?? '',
	dueDate: cost.invoice?.dueDate ?? null,
	paidDate: cost.invoice?.paidDate ?? null
});

function storeReceipt(db: Database.Database, costId: number, receipt: NewReceipt, now: string) {
	db.prepare(
		`INSERT INTO cost_receipt (cost_id, name, type, size, content, added_at)
		 VALUES (@costId, @name, @type, @size, @content, @now)
		 ON CONFLICT (cost_id) DO UPDATE SET name = excluded.name, type = excluded.type,
			size = excluded.size, content = excluded.content, added_at = excluded.added_at`
	).run({ costId, ...receipt, size: receipt.content.length, now });
}

export function createCost(
	db: Database.Database,
	cost: CostDetails,
	receipt: NewReceipt | null
): number {
	return db.transaction(() => {
		const now = new Date().toISOString();
		const result = db
			.prepare(
				`INSERT INTO cost (cost_date, supplier, description, category, total, vat_kind,
					vat_amount, deductible_vat, paid_with, useful_years,
					residual_value, kind, invoice_number, due_date, paid_date, created_at, updated_at)
				 VALUES (@date, @supplier, @description, @category, @total, @vat, @vatAmount,
					@deductibleVat, @paidWith, @usefulYears,
					@residualValue, @kind, @invoiceNumber, @dueDate, @paidDate, @now, @now)`
			)
			.run({ ...columns(cost), now });
		const id = Number(result.lastInsertRowid);
		if (receipt) storeReceipt(db, id, receipt, now);
		return id;
	})();
}

/**
 * Changes a cost. The receipt stays as it is, is replaced by a new one, or is taken away.
 * Gives false when the cost is not there.
 */
export function updateCost(
	db: Database.Database,
	id: number,
	cost: CostDetails,
	receipt: NewReceipt | 'keep' | 'remove'
): boolean {
	return db.transaction(() => {
		const now = new Date().toISOString();
		const result = db
			.prepare(
				`UPDATE cost SET cost_date = @date, supplier = @supplier,
					description = @description, category = @category, total = @total,
					vat_kind = @vat, vat_amount = @vatAmount, deductible_vat = @deductibleVat,
					paid_with = @paidWith, useful_years = @usefulYears,
					residual_value = @residualValue, kind = @kind,
					invoice_number = @invoiceNumber, due_date = @dueDate, paid_date = @paidDate,
					updated_at = @now
				 WHERE id = @id`
			)
			.run({ ...columns(cost), id, now });
		if (result.changes !== 1) return false;
		if (receipt === 'remove') db.prepare('DELETE FROM cost_receipt WHERE cost_id = ?').run(id);
		else if (receipt !== 'keep') storeReceipt(db, id, receipt, now);
		return true;
	})();
}

/**
 * Says that an invoice of a supplier was paid, or with null that it was not after all. Gives
 * false when there is no such invoice, or when the bank says it was paid.
 */
export function setPaid(
	db: Database.Database,
	id: number,
	payment: { date: IsoDate; with: PaidWith } | null
): boolean {
	return (
		db
			.prepare(
				`UPDATE cost SET paid_date = @date, paid_with = @with, updated_at = @now
				 WHERE id = @id AND kind = 'invoice'
					AND NOT EXISTS (SELECT 1 FROM bank_line WHERE cost_id = @id)`
			)
			.run({
				id,
				date: payment?.date ?? null,
				with: payment?.with ?? 'business',
				now: new Date().toISOString()
			}).changes === 1
	);
}

/**
 * Keeps a receipt with a cost that has none. Nothing of the cost itself changes, so this
 * is also fine for a period that was filed. Gives false when there was one already.
 */
export function addReceipt(db: Database.Database, costId: number, receipt: NewReceipt): boolean {
	return db.transaction(() => {
		if (getReceipt(db, costId)) return false;
		storeReceipt(db, costId, receipt, new Date().toISOString());
		return true;
	})();
}

/** Removes a cost and its receipt. Gives false when it was not there. */
export function deleteCost(db: Database.Database, id: number): boolean {
	return db.prepare('DELETE FROM cost WHERE id = ?').run(id).changes === 1;
}

/** The file that was kept with a cost. */
export function getReceipt(
	db: Database.Database,
	costId: number
): { name: string; type: ReceiptType; content: Buffer } | undefined {
	return db
		.prepare('SELECT name, type, content FROM cost_receipt WHERE cost_id = ?')
		.get(costId) as { name: string; type: ReceiptType; content: Buffer } | undefined;
}
