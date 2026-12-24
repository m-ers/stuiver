import type Database from 'better-sqlite3';
import { MAX_ACCOUNT_NAME } from '../bank/account.ts';
import type { IsoDate } from '../dates.ts';
import type { Cents } from '../money.ts';
import { getCompany } from './company.ts';

/*
  The bank accounts of the business. A line of a statement belongs to the account with its
  IBAN. Only the owner says that an IBAN is one of the business: in the business details,
  or when asked.
*/

export type Balance = { date: IsoDate; amount: Cents };

export type BankAccount = { id: number; iban: string; name: string; opening: Balance | null };

type AccountRow = {
	id: number;
	iban: string;
	name: string;
	opening_date: IsoDate | null;
	opening_amount: Cents | null;
};

/** The first one first. */
export const listAccounts = (db: Database.Database): BankAccount[] =>
	(db.prepare('SELECT * FROM bank_account ORDER BY id').all() as AccountRow[]).map((row) => ({
		id: row.id,
		iban: row.iban,
		name: row.name,
		opening:
			row.opening_date === null ? null : { date: row.opening_date, amount: row.opening_amount! }
	}));

export const companyIban = (db: Database.Database) =>
	getCompany(db).iban.replace(/ /g, '').toUpperCase();

/**
 * The account that invoices ask to be paid to, else that of the latest movement. What was
 * entered in Stuiver and is on no statement is shown on this one.
 */
export function mainAccount(db: Database.Database): number | null {
	return (
		(db
			.prepare(
				`SELECT a.id FROM bank_account a
				 ORDER BY a.iban <> '' AND a.iban = ? DESC,
					(SELECT MAX(l.booked_on) FROM bank_line l WHERE l.iban = a.iban) DESC, a.id DESC
				 LIMIT 1`
			)
			.pluck()
			.get(companyIban(db)) as number | undefined) ?? null
	);
}

const cleanName = (name: string) =>
	name
		.replace(/[\u0000-\u001f\u007f]/g, ' ')
		.trim()
		.slice(0, MAX_ACCOUNT_NAME);

/** The account of this IBAN, made when it is not there yet. */
export function ensureAccount(db: Database.Database, iban: string, name = ''): number {
	const find = db.prepare('SELECT id FROM bank_account WHERE iban = ?').pluck();
	const found = find.get(iban) as number | undefined;
	if (found !== undefined) return found;
	// An opening balance that was waiting for its account: that of the business details,
	// when those name one.
	const own = companyIban(db);
	const waiting = !own || own === iban ? (find.get('') as number | undefined) : undefined;
	if (waiting !== undefined) {
		db.prepare('UPDATE bank_account SET iban = ?, name = ? WHERE id = ?').run(
			iban,
			cleanName(name),
			waiting
		);
		return waiting;
	}
	const added = db
		.prepare('INSERT INTO bank_account (iban, name) VALUES (?, ?)')
		.run(iban, cleanName(name));
	return Number(added.lastInsertRowid);
}

export const renameAccount = (db: Database.Database, id: number, name: string) =>
	void db.prepare('UPDATE bank_account SET name = ? WHERE id = ?').run(cleanName(name), id);

export const setOpening = (db: Database.Database, id: number, opening: Balance | null) =>
	void db
		.prepare('UPDATE bank_account SET opening_date = ?, opening_amount = ? WHERE id = ?')
		.run(opening?.date ?? null, opening?.amount ?? null, id);

/** Whether nothing was read in of an account, so that it can be taken away. */
export const hasNoLines = (db: Database.Database, id: number): boolean =>
	db
		.prepare(
			`SELECT 1 FROM bank_account a JOIN bank_line l ON l.iban = a.iban WHERE a.id = ? LIMIT 1`
		)
		.get(id) === undefined;

/** Takes away an account without movements. Transfers to it have to be looked at again. */
export function removeAccount(db: Database.Database, id: number): boolean {
	return db
		.transaction(() => {
			if (!hasNoLines(db, id)) return false;
			db.prepare(
				`UPDATE bank_line SET kind = NULL, transfer_account_id = NULL, decided_at = NULL
				 WHERE transfer_account_id = ?`
			).run(id);
			return db.prepare('DELETE FROM bank_account WHERE id = ?').run(id).changes === 1;
		})
		.immediate();
}

/**
 * Says of open movements that have another account of the business on the other side that
 * they are transfers. `lineIds` and `ibans` say where to look: the lines that were just read
 * in, and the accounts that are new. What the owner took back before stays open.
 */
export function markTransfers(
	db: Database.Database,
	{ lineIds = [], ibans = [] }: { lineIds?: readonly number[]; ibans?: readonly string[] }
): number {
	const rows = db
		.prepare(
			`SELECT id, counter_iban AS counter FROM bank_line
			 WHERE kind IS NULL AND counter_iban <> '' AND counter_iban <> iban
				AND (id IN (SELECT value FROM json_each(?))
					OR counter_iban IN (SELECT value FROM json_each(?)))`
		)
		.all(JSON.stringify(lineIds), JSON.stringify(ibans)) as { id: number; counter: string }[];
	const find = db.prepare('SELECT id FROM bank_account WHERE iban = ?').pluck();
	const mark = db.prepare(
		`UPDATE bank_line SET kind = 'transfer', transfer_account_id = ?, decided_at = ?
		 WHERE id = ?`
	);
	const own = companyIban(db);
	let marked = 0;
	for (const { id, counter } of rows) {
		// The IBAN of the business details is one of the business, also before it is read in.
		const account =
			(find.get(counter) as number | undefined) ??
			(counter === own ? ensureAccount(db, counter) : undefined);
		if (account === undefined) continue;
		mark.run(account, new Date().toISOString(), id);
		marked++;
	}
	return marked;
}

/** Adds an account by hand: one whose statements are not (yet) read in. */
export function addAccount(db: Database.Database, iban: string, name: string): number {
	return db
		.transaction(() => {
			// Added by hand, so perhaps a second account: it does not take over an opening
			// balance that was entered before the IBAN was known.
			if (iban !== companyIban(db)) {
				db.prepare(
					`INSERT INTO bank_account (iban, name) VALUES (?, ?) ON CONFLICT (iban) DO NOTHING`
				).run(iban, cleanName(name));
			}
			const id = ensureAccount(db, iban, name);
			markTransfers(db, { ibans: [iban] });
			return id;
		})
		.immediate();
}
