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
import { nameKey } from '../plain-text.ts';
import { contactFor, dropLeftOver } from './clients.ts';

type CostRow = {
	id: number;
	cost_date: IsoDate;
	supplier: string;
	contact_id: number | null;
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
// The supplier goes by the name of the contact, so that a renamed contact is renamed here too.
const SELECT = `SELECT c.id, c.cost_date, COALESCE(ct.name, c.supplier) AS supplier, c.contact_id,
		c.description, c.category, c.total,
		c.vat_kind, c.vat_amount, c.deductible_vat,
		CASE WHEN l.id IS NULL THEN c.paid_with ELSE 'business' END AS paid_with,
		c.useful_years, c.residual_value, c.kind, c.invoice_number, c.due_date,
		COALESCE(l.booked_on, c.paid_date) AS paid_date, l.id AS line_id,
		r.name AS receipt_name, r.type AS receipt_type, r.size AS receipt_size
	FROM cost c LEFT JOIN cost_receipt r ON r.cost_id = c.id
	LEFT JOIN client ct ON ct.id = c.contact_id
	LEFT JOIN bank_line l ON l.cost_id = c.id`;

const toCost = (row: CostRow): Cost => ({
	id: row.id,
	date: row.cost_date,
	supplier: row.supplier,
	...(row.contact_id !== null && { contactId: row.contact_id }),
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
 * The contacts, those with the most costs first, each with what their last cost had: to pick
 * a supplier from, and to fill the form in with. A name is offered once.
 */
export function listSuppliers(db: Database.Database): KnownSupplier[] {
	const rows = db
		.prepare(
			`SELECT ct.name, last.cost_date AS date, last.category, last.vat_kind AS vat
			 FROM client ct LEFT JOIN (
				SELECT contact_id, cost_date, category, vat_kind,
					ROW_NUMBER() OVER (PARTITION BY contact_id ORDER BY cost_date DESC, id DESC) AS place,
					COUNT(*) OVER (PARTITION BY contact_id) AS uses
				FROM cost
			 ) last ON last.contact_id = ct.id AND last.place = 1
			 ORDER BY COALESCE(last.uses, 0) DESC, last.cost_date DESC, ct.name COLLATE NOCASE, ct.id`
		)
		.all() as { name: string; date: IsoDate | null; category: CostCategory; vat: CostVat }[];
	const offered = new Map<string, KnownSupplier>();
	for (const { name, date, category, vat } of rows) {
		if (!offered.has(nameKey(name))) {
			offered.set(nameKey(name), date === null ? { name } : { name, date, category, vat });
		}
	}
	return [...offered.values()];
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
	receipt: NewReceipt | null,
	/** The contact the form was opened for: meant when two contacts go by one name. */
	preferred?: number
): number {
	return db.transaction(() => {
		const now = new Date().toISOString();
		const result = db
			.prepare(
				`INSERT INTO cost (cost_date, supplier, contact_id, description, category, total, vat_kind,
					vat_amount, deductible_vat, paid_with, useful_years,
					residual_value, kind, invoice_number, due_date, paid_date, created_at, updated_at)
				 VALUES (@date, @supplier, @contactId, @description, @category, @total, @vat, @vatAmount,
					@deductibleVat, @paidWith, @usefulYears,
					@residualValue, @kind, @invoiceNumber, @dueDate, @paidDate, @now, @now)`
			)
			.run({ ...columns(cost), contactId: contactFor(db, cost.supplier, preferred), now });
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
	receipt: NewReceipt | 'keep' | 'remove',
	/** The supplier field was not touched: the cost stays with its contact. */
	supplierKept = false
): boolean {
	return db.transaction(() => {
		const now = new Date().toISOString();
		const before = db.prepare('SELECT supplier, contact_id FROM cost WHERE id = ?').get(id) as
			{ supplier: string; contact_id: number | null } | undefined;
		if (!before) return false;
		const kept = supplierKept && before.contact_id !== null;
		const supplier = kept ? before.supplier : cost.supplier;
		const contactId = kept
			? before.contact_id
			: contactFor(db, supplier, before.contact_id ?? undefined);
		const result = db
			.prepare(
				`UPDATE cost SET cost_date = @date, supplier = @supplier, contact_id = @contactId,
					description = @description, category = @category, total = @total,
					vat_kind = @vat, vat_amount = @vatAmount, deductible_vat = @deductibleVat,
					paid_with = @paidWith, useful_years = @usefulYears,
					residual_value = @residualValue, kind = @kind,
					invoice_number = @invoiceNumber, due_date = @dueDate, paid_date = @paidDate,
					updated_at = @now
				 WHERE id = @id`
			)
			.run({ ...columns(cost), supplier, contactId, id, now });
		if (result.changes !== 1) return false;
		if (before.contact_id !== null && before.contact_id !== contactId) {
			dropLeftOver(db, before.contact_id);
		}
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

/** Gives costs other VAT, as when they turn out to fall under another VAT scheme. */
export function setVat(
	db: Database.Database,
	costs: readonly ({ id: number } & Pick<CostDetails, 'vat' | 'vatAmount' | 'deductibleVat'>)[]
): void {
	const change = db.prepare(
		`UPDATE cost SET vat_kind = @vat, vat_amount = @vatAmount, deductible_vat = @deductibleVat,
			updated_at = @now
		 WHERE id = @id`
	);
	const now = new Date().toISOString();
	db.transaction(() => {
		for (const { id, vat, vatAmount, deductibleVat } of costs) {
			change.run({ id, vat, vatAmount, deductibleVat, now });
		}
	})();
}

/**
 * Removes a cost and its receipt, and the contact that was only made for it. Gives false when
 * it was not there.
 */
export function deleteCost(db: Database.Database, id: number): boolean {
	return db.transaction(() => {
		const contactId = db.prepare('SELECT contact_id FROM cost WHERE id = ?').pluck().get(id) as
			number | null | undefined;
		if (db.prepare('DELETE FROM cost WHERE id = ?').run(id).changes !== 1) return false;
		if (contactId) dropLeftOver(db, contactId);
		return true;
	})();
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
