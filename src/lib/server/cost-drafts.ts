import type Database from 'better-sqlite3';
import type { CostFormValues, ReceiptType } from '../cost.ts';
import { nameKey } from '../plain-text.ts';
import { contactNamed, dropLeftOver, getClient } from './clients.ts';
import { createCost, type NewReceipt } from './costs.ts';
import type { CostDetails } from '../cost.ts';

/* Costs that are saved unfinished. They are no costs yet: nothing counts them. */

export type CostDraft = {
	id: number;
	values: CostFormValues;
	receipt: { name: string; type: ReceiptType } | null;
	/** The contact the supplier is; null for a name that is not a contact (yet). */
	contactId: number | null;
};

type Row = {
	id: number;
	fields: string;
	receipt_name: string | null;
	receipt_type: ReceiptType | null;
	contact_id: number | null;
};

const SELECT = 'SELECT id, fields, receipt_name, receipt_type, contact_id FROM cost_draft';

const toDraft = (row: Row): CostDraft => ({
	id: row.id,
	values: JSON.parse(row.fields) as CostFormValues,
	contactId: row.contact_id,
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

/** The drafts of a contact. */
export const draftsOf = (db: Database.Database, contactId: number): CostDraft[] =>
	listDrafts(db).filter((draft) => draft.contactId === contactId);

function write(
	db: Database.Database,
	id: number,
	values: CostFormValues,
	contactId: number | null
): void {
	db.prepare('UPDATE cost_draft SET fields = ?, contact_id = ? WHERE id = ?').run(
		JSON.stringify(values),
		contactId,
		id
	);
}

/** Has the drafts of a contact follow its new name. */
export function renameInDrafts(db: Database.Database, contactId: number, name: string): void {
	for (const { id, values } of draftsOf(db, contactId)) {
		write(db, id, { ...values, supplier: name }, contactId);
	}
}

/** Gives a contact the drafts that named it before it was there. */
export function claimDrafts(db: Database.Database, contactId: number, name: string): void {
	for (const { id, values, contactId: taken } of listDrafts(db)) {
		if (taken === null && nameKey(values.supplier) === nameKey(name)) {
			write(db, id, values, contactId);
		}
	}
}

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
	receipt: NewReceipt | 'keep' | 'remove',
	{ preferred, kept = false }: { preferred?: number; kept?: boolean } = {}
): number | null {
	return db.transaction(() => {
		const before = id === null ? undefined : getDraft(db, id);
		if (id !== null && !before) return null;
		const now = new Date().toISOString();
		// An untouched supplier field stays with its contact, whatever that is called by now.
		const linked = kept && before?.contactId ? getClient(db, before.contactId) : undefined;
		const fields = linked ? { ...values, supplier: linked.name } : values;
		const contactId =
			linked?.id ??
			contactNamed(db, values.supplier, preferred ?? before?.contactId ?? undefined) ??
			null;
		const draft =
			id ??
			Number(
				db
					.prepare("INSERT INTO cost_draft (fields, created_at, updated_at) VALUES ('', ?, ?)")
					.run(now, now).lastInsertRowid
			);
		write(db, draft, fields, contactId);
		db.prepare('UPDATE cost_draft SET updated_at = ? WHERE id = ?').run(now, draft);
		if (before?.contactId && before.contactId !== contactId) dropLeftOver(db, before.contactId);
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
	receipt: NewReceipt | 'keep' | 'remove',
	supplierKept = false
): number | null {
	return db.transaction(() => {
		const draft = getDraft(db, id);
		if (!draft) return null;
		const linked = draft.contactId ? getClient(db, draft.contactId) : undefined;
		const kept =
			receipt === 'remove'
				? null
				: receipt === 'keep'
					? (getDraftReceipt(db, id) ?? null)
					: receipt;
		const supplier = supplierKept && linked ? linked.name : cost.supplier;
		const made = createCost(db, { ...cost, supplier }, kept, linked?.id);
		deleteDraft(db, id);
		if (linked) dropLeftOver(db, linked.id);
		return made;
	})();
}
