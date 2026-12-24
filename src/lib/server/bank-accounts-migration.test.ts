import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { bankBalance } from '../ledger/bookings.ts';
import { listAccounts } from './bank-accounts.ts';
import { readBalances, readBookings } from './ledger.ts';
import { migrate } from './migrate.ts';
import { migrations } from './migrations/index.ts';

const OLD = 'NL91ABNA0417164300';
const NEW = 'NL02RABO0123456789';

type Line = [
	iban: string,
	date: string,
	amount: number,
	kind: string | null,
	counter?: string,
	name?: string
];

/** A database as it was with one opening balance for all that was read in. */
function before(opening: [string, number] | null, lines: Line[], companyIban = NEW) {
	const db = new Database(':memory:');
	db.pragma('foreign_keys = ON');
	db.pragma('recursive_triggers = ON');
	migrate(
		db,
		migrations.filter((migration) => migration.version < 12)
	);
	db.prepare(
		`INSERT INTO company (id, name, address, postcode, city, kvk, vat_id, vat_scheme, iban,
			account_holder, email, phone, payment_term_days, updated_at)
		 VALUES (1, '', '', '', '', '', '', 'standard', ?, '', '', '', 14, 'x')`
	).run(companyIban);
	const insert = db.prepare(
		`INSERT INTO bank_line (format, iban, booked_on, amount, name, counter_iban, description,
			bank_ref, kind, decided_at) VALUES ('camt', ?, ?, ?, ?, ?, '', '', ?, ?)`
	);
	db.exec(
		"INSERT INTO bank_import (id, file_name, format, imported_at) VALUES (1, 'a', 'camt', 'x')"
	);
	for (const [iban, date, amount, kind, counter = '', name = ''] of lines) {
		insert.run(iban, date, amount, name, counter, kind, kind && 't');
	}
	db.prepare('INSERT INTO bank_import_line SELECT 1, id FROM bank_line').run();
	if (opening) db.prepare('INSERT INTO bank_opening VALUES (1, ?, ?)').run(...opening);
	return db;
}

const bank = (db: Database.Database, to = '9999-12-31') =>
	readBalances(db, { from: '1000-01-01', to }).find((one) => one.id === 'bank')!.closing;
const balances = (db: Database.Database) => {
	const bookings = readBookings(db);
	return listAccounts(db).map((account) => [account.iban, bankBalance(bookings, account.id)]);
};

describe('the move to several bank accounts', () => {
	it('gives the opening balance to the one account there was, with every line as it was', () => {
		const db = before(
			['2026-01-01', 100_000],
			[
				[OLD, '2025-12-30', -500, 'private'],
				[OLD, '2026-02-01', -2000, 'private'],
				[OLD, '2026-02-02', 700, null]
			],
			OLD
		);
		const columns = `id, format, iban, booked_on, amount, name, counter_iban, description,
			bank_ref, kind, cost_id, made, decided_at`;
		const all = (sql: string) => db.prepare(sql).all();
		const lines = all(`SELECT ${columns} FROM bank_line ORDER BY id`);
		migrate(db, migrations);
		expect(all(`SELECT ${columns} FROM bank_line ORDER BY id`)).toEqual(lines);
		expect(all('SELECT COUNT(*) AS n FROM bank_import_line')).toEqual([{ n: 3 }]);
		expect(all('PRAGMA foreign_key_check')).toEqual([]);
		expect(listAccounts(db)).toEqual([
			{ id: 1, iban: OLD, name: '', opening: { date: '2026-01-01', amount: 100_000 } }
		]);
		expect([bank(db, '2026-01-01'), bank(db)]).toEqual([100_000, 98_000]);
	});

	it('keeps every balance of the books after a move to another account', () => {
		const db = before(
			['2026-01-01', 100_000],
			[
				[OLD, '2026-02-01', -2000, 'private'],
				// The owner was told to ignore the transfer: both sides.
				[OLD, '2026-03-01', -98_000, 'ignore', NEW],
				[NEW, '2026-03-02', 98_000, 'ignore', OLD],
				[NEW, '2026-03-05', 1000, 'private']
			]
		);
		migrate(db, migrations);
		expect([bank(db, '2026-01-01'), bank(db, '2026-02-01'), bank(db)]).toEqual([
			100_000, 98_000, 99_000
		]);
		expect(balances(db)).toEqual([
			[OLD, 0],
			[NEW, 99_000]
		]);
	});

	it('leaves the total as it was when the balance was given after the move', () => {
		const db = before(
			['2026-04-01', 50_000],
			[
				[OLD, '2026-02-01', -2000, 'private'],
				[NEW, '2026-03-05', 1000, 'private'],
				[NEW, '2026-05-01', -100, 'private']
			]
		);
		migrate(db, migrations);
		expect([bank(db, '2026-04-01'), bank(db)]).toEqual([50_000, 49_900]);
		// The account in use has the balance, the other one was empty then.
		expect(balances(db)).toEqual([
			[NEW, 49_900],
			[OLD, 0]
		]);
	});

	it('does not turn an ignored line into a transfer when the other side was booked', () => {
		const db = before(null, [
			[OLD, '2026-03-01', -500, 'ignore', NEW],
			[NEW, '2026-03-02', 500, 'private', OLD]
		]);
		migrate(db, migrations);
		expect(db.prepare('SELECT kind FROM bank_line ORDER BY id').pluck().all()).toEqual([
			'ignore',
			'private'
		]);
		expect(bank(db)).toBe(500);
	});

	it('keeps a balance that was given before anything was read in', () => {
		const db = before(['2026-01-01', 1234], [], '');
		migrate(db, migrations);
		expect(listAccounts(db)).toEqual([
			{ id: 1, iban: '', name: '', opening: { date: '2026-01-01', amount: 1234 } }
		]);
		expect(bank(db)).toBe(1234);
	});

	it('makes nothing where there was nothing', () => {
		const db = before(null, []);
		migrate(db, migrations);
		expect(listAccounts(db)).toEqual([]);
		expect(readBookings(db)).toEqual([]);
	});
});
