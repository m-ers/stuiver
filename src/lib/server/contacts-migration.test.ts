import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { listClients } from './clients.ts';
import { listCosts } from './costs.ts';
import { migrate } from './migrate.ts';
import { migrations } from './migrations/index.ts';

/** A database as it was when a supplier was only a name on a cost. */
function before(clients: string[], costs: [supplier: string, date: string, total: number][]) {
	const db = new Database(':memory:');
	db.pragma('foreign_keys = ON');
	db.pragma('recursive_triggers = ON');
	migrate(
		db,
		migrations.filter((migration) => migration.version < 18)
	);
	for (const name of clients) {
		db.prepare("INSERT INTO client (name, created_at, updated_at) VALUES (?, 'x', 'x')").run(name);
	}
	for (const [supplier, date, total] of costs) {
		db.prepare(
			`INSERT INTO cost (cost_date, supplier, category, total, vat_kind, vat_amount,
				deductible_vat, created_at, updated_at)
			 VALUES (?, ?, 'office', ?, 'none', 0, 0, 'x', 'x')`
		).run(date, supplier, total);
	}
	return db;
}

const names = (db: Database.Database) => listClients(db).map((one) => one.name);

describe('the move to one list of contacts', () => {
	it('matches suppliers to clients and to each other, whatever their spelling', () => {
		const db = before(
			['Café De Zon'],
			[
				['cafe de zon ', '2026-01-01', 100],
				['KPN', '2026-01-02', 200],
				['  Kpn', '2026-02-02', 300],
				['Énergie  Direct', '2026-01-03', 400],
				['energie direct', '2026-01-01', 500]
			]
		);
		const before_ = db.prepare('SELECT * FROM cost ORDER BY id').all();
		migrate(db, migrations);
		// Spelled as on the newest cost.
		expect(names(db)).toEqual(['Café De Zon', 'Kpn', 'Énergie  Direct']);
		expect(
			listCosts(db)
				.toSorted((a, b) => a.id - b.id)
				.map((cost) => cost.supplier)
		).toEqual(['Café De Zon', 'Kpn', 'Kpn', 'Énergie  Direct', 'Énergie  Direct']);
		// Nothing of a cost is changed: what was typed stays.
		const after = db.prepare('SELECT * FROM cost ORDER BY id').all() as object[];
		expect(after.map((row) => ({ ...row, contact_id: undefined }))).toEqual(
			before_.map((row) => ({ ...(row as object), contact_id: undefined }))
		);
		expect(db.pragma('foreign_key_check')).toEqual([]);
	});

	it('leaves two clients with one name, and gives the costs to the one with invoices', () => {
		const db = before(['Jansen', 'jansen'], [['Jansen', '2026-01-01', 100]]);
		db.exec(`INSERT INTO invoice (client_id, invoice_date, delivery_date, created_at, updated_at)
			VALUES (2, '2026-01-01', '2026-01-01', 'x', 'x')`);
		migrate(db, migrations);
		expect(names(db)).toEqual(['Jansen', 'jansen']);
		expect(listCosts(db)[0]!.contactId).toBe(2);
	});

	it('gives a draft the contact it names', () => {
		const db = before(['Jansen'], [['KPN', '2026-01-01', 100]]);
		for (const supplier of ['kpn', 'Nog niet', '']) {
			db.prepare(
				"INSERT INTO cost_draft (fields, created_at, updated_at) VALUES (?, 'x', 'x')"
			).run(JSON.stringify({ supplier }));
		}
		migrate(db, migrations);
		expect(db.prepare('SELECT contact_id FROM cost_draft ORDER BY id').pluck().all()).toEqual([
			2,
			null,
			null
		]);
		expect(names(db)).toEqual(['Jansen', 'KPN']);
	});

	it('makes nothing where there was nothing', () => {
		const db = before([], []);
		migrate(db, migrations);
		expect(names(db)).toEqual([]);
	});
});
