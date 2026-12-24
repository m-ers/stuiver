import type Database from 'better-sqlite3';
import type { Client, ClientDetails } from '../client.ts';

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
	return Number(result.lastInsertRowid);
}

/**
 * Changes a client. Invoices that are already issued keep the details they were sent
 * with, until such an invoice is changed itself.
 */
export function updateClient(db: Database.Database, id: number, client: ClientDetails): boolean {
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

/** How many invoices, drafts included, were made for a client. */
export function countInvoicesOf(db: Database.Database, clientId: number): number {
	return db
		.prepare('SELECT COUNT(*) FROM invoice WHERE client_id = ?')
		.pluck()
		.get(clientId) as number;
}

/**
 * Deletes a client that has no invoices. A client with invoices stays: the invoices
 * belong to the bookkeeping and point to it.
 */
export function deleteClient(db: Database.Database, id: number): 'deleted' | 'has-invoices' {
	return db.transaction(() => {
		if (countInvoicesOf(db, id) > 0) return 'has-invoices';
		db.prepare('DELETE FROM client WHERE id = ?').run(id);
		return 'deleted';
	})();
}
