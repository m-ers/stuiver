import type Database from 'better-sqlite3';
import {
	MAX_RECEIPT_BYTES,
	receiptTypeOf,
	type Cost,
	type CostCategory,
	type CostDetails,
	type CostVat,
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
	receipt_name: string | null;
	receipt_type: ReceiptType | null;
	receipt_size: number | null;
};

// The receipt itself is left out: lists and screens only need to know that there is one.
const SELECT = `SELECT c.id, c.cost_date, c.supplier, c.description, c.category, c.total,
		c.vat_kind, c.vat_amount, c.deductible_vat, c.paid_with,
		c.useful_years, c.residual_value,
		r.name AS receipt_name, r.type AS receipt_type, r.size AS receipt_size
	FROM cost c LEFT JOIN cost_receipt r ON r.cost_id = c.id`;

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

/** The names of suppliers that were used before, the most used first: to pick from. */
export function listSuppliers(db: Database.Database): string[] {
	return db
		.prepare(
			`SELECT supplier FROM cost GROUP BY supplier COLLATE NOCASE
			 ORDER BY COUNT(*) DESC, MAX(cost_date) DESC LIMIT 200`
		)
		.pluck()
		.all() as string[];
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
	residualValue: cost.depreciation?.residualValue ?? 0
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
					residual_value, created_at, updated_at)
				 VALUES (@date, @supplier, @description, @category, @total, @vat, @vatAmount,
					@deductibleVat, @paidWith, @usefulYears,
					@residualValue, @now, @now)`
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
					residual_value = @residualValue,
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
