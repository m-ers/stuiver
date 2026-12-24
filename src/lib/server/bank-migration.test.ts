import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { migrate } from './migrate.ts';
import { migrations } from './migrations/index.ts';

/** A database as it was while a bank line could hold one payment. */
function before() {
	const db = new Database(':memory:');
	db.pragma('foreign_keys = ON');
	db.pragma('recursive_triggers = ON');
	migrate(
		db,
		migrations.filter((migration) => migration.version < 11)
	);
	db.exec(`
		INSERT INTO client (id, name, created_at, updated_at) VALUES (1, 'Jansen', 'x', 'x');
		INSERT INTO invoice (id, client_id, status, number, number_year, number_sequence,
			invoice_date, delivery_date, due_date, seller, buyer, subtotal, vat_total, total,
			issued_at, created_at, updated_at)
		VALUES (1, 1, 'issued', '2026-0001', 2026, 1, '2026-03-01', '2026-03-01', '2026-03-15',
			'{}', '{}', 10000, 2100, 12100, 'x', 'x', 'x');
		INSERT INTO payment (id, invoice_id, paid_on, amount, created_at) VALUES
			(1, 1, '2026-03-20', 6000, 'x'), (2, 1, '2026-03-21', 6100, 'x');
		INSERT INTO cost (id, cost_date, supplier, category, total, vat_kind, vat_amount,
			deductible_vat, paid_with, created_at, updated_at)
		VALUES (1, '2026-03-20', 'KPN', 'phone', 1210, 'high', 210, 210, 'business', 'x', 'x');
		INSERT INTO bank_import (id, file_name, format, imported_at) VALUES (1, 'a.xml', 'camt', 'x');
	`);
	const line = db.prepare(
		`INSERT INTO bank_line (id, format, iban, booked_on, amount, name, counter_iban, description,
			bank_ref, kind, payment_id, cost_id, made, decided_at)
		 VALUES (?, 'camt', 'NL91ABNA0417164300', '2026-03-22', ?, 'n', '', 'd', '', ?, ?, ?, ?, ?)`
	);
	// Made from the line, tied, a cost, private, open, and one that was removed again.
	line.run(1, 6000, 'payment', 1, null, 1, 't1');
	line.run(2, 6100, 'payment', 2, null, 0, 't2');
	line.run(3, -1210, 'cost', null, 1, 1, 't3');
	line.run(4, -500, 'private', null, null, 0, 't4');
	line.run(5, 700, null, null, null, 0, null);
	line.run(9, 100, null, null, null, 0, null);
	db.prepare('DELETE FROM bank_line WHERE id = 9').run();
	db.prepare('INSERT INTO bank_import_line SELECT 1, id FROM bank_line').run();
	return db;
}

const all = (db: Database.Database, sql: string) => db.prepare(sql).all();

describe('the move to several payments per bank line', () => {
	it('takes along every line with what was said of it', () => {
		const db = before();
		const columns = `id, format, iban, booked_on, amount, name, counter_iban, description,
			bank_ref, kind, cost_id, decided_at`;
		const lines = all(db, `SELECT ${columns} FROM bank_line ORDER BY id`);
		const held = all(db, 'SELECT * FROM bank_import_line ORDER BY line_id');
		migrate(db, migrations);
		expect(all(db, `SELECT ${columns} FROM bank_line ORDER BY id`)).toEqual(lines);
		expect(all(db, 'SELECT * FROM bank_import_line ORDER BY line_id')).toEqual(held);
		expect(all(db, 'SELECT * FROM bank_payment ORDER BY payment_id')).toEqual([
			{ payment_id: 1, line_id: 1, made: 1 },
			{ payment_id: 2, line_id: 2, made: 0 }
		]);
		expect(all(db, 'SELECT id FROM bank_line WHERE made = 1')).toEqual([{ id: 3 }]);
		expect(all(db, 'PRAGMA foreign_key_check')).toEqual([]);
	});

	it('keeps the rules of the database, and never gives an id out again', () => {
		const db = before();
		migrate(db, migrations);
		const added = db
			.prepare(
				`INSERT INTO bank_line (format, iban, booked_on, amount, name, counter_iban, description,
					bank_ref) VALUES ('camt', 'x', '2026-04-01', 1, '', '', '', '')`
			)
			.run();
		expect(added.lastInsertRowid).toBe(10);
		db.prepare('DELETE FROM payment WHERE id = 1').run();
		db.prepare('DELETE FROM cost WHERE id = 1').run();
		expect(all(db, 'SELECT id, kind FROM bank_line WHERE id IN (1, 3)')).toEqual([
			{ id: 1, kind: null },
			{ id: 3, kind: null }
		]);
		expect(all(db, 'SELECT payment_id FROM bank_payment')).toEqual([{ payment_id: 2 }]);
		db.prepare('DELETE FROM bank_line WHERE id = 2').run();
		expect(all(db, 'SELECT * FROM bank_payment')).toEqual([]);
		expect(all(db, 'SELECT line_id FROM bank_import_line WHERE line_id = 2')).toEqual([]);
	});
});
