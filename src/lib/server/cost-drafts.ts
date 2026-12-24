import type Database from 'better-sqlite3';
import type { CostFormValues, ReceiptType } from '../cost.ts';
import { createCost, type NewReceipt } from './costs.ts';
import type { CostDetails } from '../cost.ts';

/* Costs that are saved unfinished. They are no costs yet: nothing counts them. */

export type CostDraft = {
	id: number;
	values: CostFormValues;
	receipt: { name: string; type: ReceiptType } | null;
};

type Row = {
	id: number;
	fields: string;
	receipt_name: string | null;
	receipt_type: ReceiptType | null;
};

const SELECT = 'SELECT id, fields, receipt_name, receipt_type FROM cost_draft';

const toDraft = (row: Row): CostDraft => ({
	id: row.id,
	values: JSON.parse(row.fields) as CostFormValues,
	receipt: row.receipt_name === null ? null : { name: row.receipt_name, type: row.receipt_type! }
});

/** The newest first. */
export const listDrafts = (db: Database.Database): CostDraft[] =>
	(db.prepare(`${SELECT} ORDER BY id DESC`).all() as Row[]).map(toDraft);

export const countDrafts = (db: Database.Database): number =>
	db.prepare('SELECT COUNT(*) FROM cost_draft').pluck().get() as number;

export function getDraft(db: Database.Database, id: number): CostDraft | undefined {
	const row = db.prepare(`${SELECT} WHERE id = ?`).get(id) as Row | undefined;
	return row && toDraft(row);
}

export const getDraftReceipt = (db: Database.Database, id: number) =>
	db
		.prepare(
			`SELECT receipt_name AS name, receipt_type AS type, receipt AS content
			 FROM cost_draft WHERE id = ? AND receipt IS NOT NULL`
		)
		.get(id) as NewReceipt | undefined;

/** Whether there is anything to keep. */
export const isEmptyDraft = (values: CostFormValues, hasReceipt: boolean): boolean =>
	!hasReceipt &&
	[values.supplier, values.total, values.description, values.category, values.invoiceNumber].every(
		(value) => value === ''
	);

/**
 * Saves a draft, a new one without an id. The receipt stays as it is, is replaced, or is
 * taken away. Gives the id, or null when the draft is gone.
 */
export function saveDraft(
	db: Database.Database,
	id: number | null,
	values: CostFormValues,
	receipt: NewReceipt | 'keep' | 'remove'
): number | null {
	return db.transaction(() => {
		const now = new Date().toISOString();
		const fields = JSON.stringify(values);
		let draft = id;
		if (draft === null) {
			draft = Number(
				db
					.prepare('INSERT INTO cost_draft (fields, created_at, updated_at) VALUES (?, ?, ?)')
					.run(fields, now, now).lastInsertRowid
			);
		} else if (
			db
				.prepare('UPDATE cost_draft SET fields = ?, updated_at = ? WHERE id = ?')
				.run(fields, now, draft).changes !== 1
		) {
			return null;
		}
		if (receipt !== 'keep') {
			const file = receipt === 'remove' ? null : receipt;
			db.prepare(
				'UPDATE cost_draft SET receipt_name = ?, receipt_type = ?, receipt = ? WHERE id = ?'
			).run(file?.name ?? null, file?.type ?? null, file?.content ?? null, draft);
		}
		return draft;
	})();
}

export const deleteDraft = (db: Database.Database, id: number): boolean =>
	db.prepare('DELETE FROM cost_draft WHERE id = ?').run(id).changes === 1;

/**
 * Makes a draft into a cost, in one step: it is never there twice. Without a new receipt the
 * one of the draft goes along. Gives null when the draft is gone, as after saving twice.
 */
export function completeDraft(
	db: Database.Database,
	id: number,
	cost: CostDetails,
	receipt: NewReceipt | 'keep' | 'remove'
): number | null {
	return db.transaction(() => {
		if (!getDraft(db, id)) return null;
		const kept =
			receipt === 'remove'
				? null
				: receipt === 'keep'
					? (getDraftReceipt(db, id) ?? null)
					: receipt;
		const made = createCost(db, cost, kept);
		deleteDraft(db, id);
		return made;
	})();
}
