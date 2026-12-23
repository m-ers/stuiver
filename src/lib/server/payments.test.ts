import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { migrate } from './migrate.ts';
import { migrations } from './migrations/index.ts';

/** A database as it was before invoices could hold several payments. */
function before() {
	const db = new Database(':memory:');
	db.pragma('foreign_keys = ON');
	db.pragma('recursive_triggers = ON');
	migrate(
		db,
		migrations.filter((migration) => migration.version < 7)
	);
	db.prepare(
		"INSERT INTO client (id, name, created_at, updated_at) VALUES (1, 'Jansen', 'x', 'x')"
	).run();
	const invoice = db.prepare(
		`INSERT INTO invoice (id, client_id, status, number, number_year, number_sequence,
			invoice_date, delivery_date, due_date, seller, buyer, subtotal, vat_total, total,
			issued_at, paid_on, paid_amount, created_at, updated_at)
		 VALUES (@id, 1, 'issued', printf('2026-%04d', @id), 2026, @id, '2026-03-01', '2026-03-01',
			'2026-03-15', '{}', '{}', 10000, 2100, 12100, 'x', @paidOn, @paidAmount, 'x', 'changed')`
	);
	// Paid in full, paid before it was raised, marked as paid with nothing left, and open.
	invoice.run({ id: 1, paidOn: '2026-03-20', paidAmount: 12_100 });
	invoice.run({ id: 2, paidOn: '2026-03-10', paidAmount: 6050 });
	invoice.run({ id: 3, paidOn: '2026-03-11', paidAmount: 0 });
	invoice.run({ id: 4, paidOn: null, paidAmount: null });
	return db;
}

describe('the move to a table of payments', () => {
	it('takes along every payment with its date and amount', () => {
		const db = before();
		const invoices = db.prepare('SELECT * FROM invoice ORDER BY id').all();
		migrate(db, migrations);
		expect(db.prepare('SELECT invoice_id, paid_on, amount FROM payment ORDER BY id').all()).toEqual(
			[
				{ invoice_id: 2, paid_on: '2026-03-10', amount: 6050 },
				{ invoice_id: 1, paid_on: '2026-03-20', amount: 12_100 }
			]
		);
		// The invoices themselves, the old columns included, are as they were.
		expect(db.prepare('SELECT * FROM invoice ORDER BY id').all()).toEqual(invoices);
	});
});
