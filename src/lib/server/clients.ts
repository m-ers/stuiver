import type Database from 'better-sqlite3';
import { mergeClientDetails, type Client, type ClientDetails } from '../client.ts';
import { nameKey } from '../plain-text.ts';
import { claimDrafts, draftsOf, renameInDrafts } from './cost-drafts.ts';

/*
  A client here is any contact: someone invoices go to, costs come from, or both.
*/

type ClientRow = {
	id: number;
	name: string;
	contact: string;
	address: string;
	postcode: string;
	city: string;
	email: string;
	kvk: string;
	vat_id: string;
	phone: string;
	payment_term_days: number | null;
};

const toClient = (row: ClientRow): Client => ({
	id: row.id,
	name: row.name,
	contact: row.contact,
	address: row.address,
	postcode: row.postcode,
	city: row.city,
	email: row.email,
	...(row.phone && { phone: row.phone }),
	kvk: row.kvk,
	vatId: row.vat_id,
	paymentTermDays: row.payment_term_days
});

/** All clients, by name. */
export function listClients(db: Database.Database): Client[] {
	const rows = db
		.prepare('SELECT * FROM client ORDER BY name COLLATE NOCASE, id')
		.all() as ClientRow[];
	return rows.map(toClient);
}

export function getClient(db: Database.Database, id: number): Client | undefined {
	const row = db.prepare('SELECT * FROM client WHERE id = ?').get(id) as ClientRow | undefined;
	return row && toClient(row);
}

export function createClient(db: Database.Database, client: ClientDetails): number {
	const now = new Date().toISOString();
	const result = db
		.prepare(
			`INSERT INTO client (name, contact, address, postcode, city, email, phone, kvk, vat_id,
				payment_term_days, created_at, updated_at)
			 VALUES (@name, @contact, @address, @postcode, @city, @email, @phone, @kvk, @vatId,
				@paymentTermDays, @now, @now)`
		)
		.run({ ...client, phone: client.phone ?? '', now });
	const id = Number(result.lastInsertRowid);
	claimDrafts(db, id, client.name);
	return id;
}

/**
 * Changes a client. Invoices that are already issued keep the details they were sent
 * with, until such an invoice is changed itself.
 */
export function updateClient(db: Database.Database, id: number, client: ClientDetails): boolean {
	return db.transaction(() => {
		if (!write(db, id, client)) return false;
		// Edited by hand: it stays, also when nothing is left on it.
		db.prepare('UPDATE client SET from_cost = 0 WHERE id = ?').run(id);
		renameInDrafts(db, id, client.name);
		claimDrafts(db, id, client.name);
		return true;
	})();
}

function write(db: Database.Database, id: number, client: ClientDetails): boolean {
	const result = db
		.prepare(
			`UPDATE client SET name = @name, contact = @contact, address = @address,
				postcode = @postcode, city = @city, email = @email, phone = @phone,
				kvk = @kvk, vat_id = @vatId,
				payment_term_days = @paymentTermDays, updated_at = @now
			 WHERE id = @id`
		)
		.run({ ...client, phone: client.phone ?? '', id, now: new Date().toISOString() });
	return result.changes === 1;
}

/**
 * The contact that goes by this name. Of two, the preferred one is meant, and otherwise the
 * one with the most costs.
 */
export function contactNamed(
	db: Database.Database,
	name: string,
	preferred?: number
): number | undefined {
	const uses = db.prepare('SELECT COUNT(*) FROM cost WHERE contact_id = ?').pluck();
	const alike = listClients(db)
		.filter((one) => nameKey(one.name) === nameKey(name))
		.map((one) => ({ id: one.id, costs: uses.get(one.id) as number }))
		.sort((a, b) => b.costs - a.costs || a.id - b.id);
	return (alike.find((one) => one.id === preferred) ?? alike[0])?.id;
}

/** The contact a supplier name stands for; a new name becomes a contact. */
export function contactFor(db: Database.Database, name: string, preferred?: number): number {
	const found = contactNamed(db, name, preferred);
	if (found !== undefined) return found;
	const id = createClient(db, {
		name,
		contact: '',
		address: '',
		postcode: '',
		city: '',
		email: '',
		kvk: '',
		vatId: '',
		paymentTermDays: null
	});
	db.prepare('UPDATE client SET from_cost = 1 WHERE id = ?').run(id);
	return id;
}

/**
 * After a supplier was corrected: removes the contact that was made for the wrong name, when
 * it has nothing but that name and nothing is on it.
 */
export function dropLeftOver(db: Database.Database, id: number): void {
	db.prepare(
		`DELETE FROM client WHERE id = ? AND from_cost = 1
			AND contact = '' AND address = '' AND postcode = '' AND city = '' AND email = ''
			AND phone = '' AND kvk = '' AND vat_id = '' AND payment_term_days IS NULL
			AND NOT EXISTS (SELECT 1 FROM invoice WHERE client_id = client.id)
			AND NOT EXISTS (SELECT 1 FROM cost WHERE contact_id = client.id)
			AND NOT EXISTS (SELECT 1 FROM cost_draft WHERE contact_id = client.id)`
	).run(id);
}

/** How many invoices, drafts included, were made for a contact. */
export function countInvoicesOf(db: Database.Database, clientId: number): number {
	return db
		.prepare('SELECT COUNT(*) FROM invoice WHERE client_id = ?')
		.pluck()
		.get(clientId) as number;
}

export function countCostsOf(db: Database.Database, clientId: number): number {
	return db
		.prepare('SELECT COUNT(*) FROM cost WHERE contact_id = ?')
		.pluck()
		.get(clientId) as number;
}

/**
 * Deletes a contact that has no invoices and no costs, drafts included. Those point to it.
 */
export function deleteClient(db: Database.Database, id: number): 'deleted' | 'in-use' {
	return db.transaction(() => {
		if (countInvoicesOf(db, id) + countCostsOf(db, id) + draftsOf(db, id).length > 0) {
			return 'in-use';
		}
		db.prepare('DELETE FROM client WHERE id = ?').run(id);
		return 'deleted';
	})();
}

/** What merging one contact into another would move. */
export function countMoved(db: Database.Database, from: Client) {
	return {
		invoices: countInvoicesOf(db, from.id),
		costs: countCostsOf(db, from.id),
		drafts: draftsOf(db, from.id).length
	};
}

/**
 * Makes two contacts one: the invoices, drafts and costs of the second go to the first, which
 * keeps its own details and takes over what it did not have. All of it or nothing. Issued
 * invoices keep the details they were sent with. Gives false when one of the two is not there.
 */
export function mergeClients(db: Database.Database, keepId: number, goneId: number): boolean {
	return db
		.transaction(() => {
			const keep = getClient(db, keepId);
			const gone = getClient(db, goneId);
			if (!keep || !gone || keep.id === gone.id) return false;
			write(db, keep.id, mergeClientDetails(keep, gone).details);
			db.prepare('UPDATE invoice SET client_id = ? WHERE client_id = ?').run(keep.id, gone.id);
			db.prepare('UPDATE cost SET contact_id = ? WHERE contact_id = ?').run(keep.id, gone.id);
			db.prepare('UPDATE cost_draft SET contact_id = ? WHERE contact_id = ?').run(keep.id, gone.id);
			renameInDrafts(db, keep.id, keep.name);
			// One of the two made or edited by hand makes the merged one so.
			db.prepare(
				'UPDATE client SET from_cost = min(from_cost, (SELECT from_cost FROM client WHERE id = ?)) WHERE id = ?'
			).run(gone.id, keep.id);
			db.prepare('DELETE FROM client WHERE id = ?').run(gone.id);
			return true;
		})
		.immediate();
}
