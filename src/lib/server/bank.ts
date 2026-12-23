import type Database from 'better-sqlite3';
import type { CostDetails } from '../cost.ts';
import {
	matchCosts,
	matchInvoices,
	type CostCandidate,
	type InvoiceCandidate,
	type Reason
} from '../bank/match.ts';
import type {
	Statement,
	StatementBalance,
	StatementFormat,
	StatementLine
} from '../bank/statement.ts';
import type { IsoDate } from '../dates.ts';
import { openAmount, owedBack } from '../invoice.ts';
import type { Cents } from '../money.ts';
import { getCompany } from './company.ts';
import { createCost, getCost, listCosts, deleteCost, type NewReceipt } from './costs.ts';
import { listInvoices } from './invoices.ts';
import { addPayment, removePayment } from './payments.ts';

export type BankKind = 'payment' | 'cost' | 'vat' | 'private' | 'ignore';

export type BankLine = {
	id: number;
	iban: string;
	date: IsoDate;
	amount: Cents;
	name: string;
	counterIban: string;
	description: string;
	/** Null while the owner has not said what it is. */
	kind: BankKind | null;
	paymentId: number | null;
	costId: number | null;
	/** Whether the payment or the cost was made from this line. */
	made: boolean;
	decidedAt: string | null;
	/** The invoice of the payment, when the line is one. */
	invoice: { id: number; number: string; clientName: string } | null;
	cost: { id: number; supplier: string; hasReceipt: boolean } | null;
};

type LineRow = Omit<BankLine, 'made' | 'invoice' | 'cost'> & {
	made: number;
	invoiceId: number | null;
	number: string | null;
	clientName: string | null;
	supplier: string | null;
	hasReceipt: number;
};

const SELECT = `SELECT l.id, l.iban, l.booked_on AS date, l.amount, l.name,
		l.counter_iban AS counterIban, l.description, l.kind, l.payment_id AS paymentId,
		l.cost_id AS costId, l.made, l.decided_at AS decidedAt,
		i.id AS invoiceId, i.number, json_extract(i.buyer, '$.name') AS clientName,
		c.supplier, EXISTS (SELECT 1 FROM cost_receipt r WHERE r.cost_id = l.cost_id) AS hasReceipt
	FROM bank_line l
	LEFT JOIN payment p ON p.id = l.payment_id
	LEFT JOIN invoice i ON i.id = p.invoice_id
	LEFT JOIN cost c ON c.id = l.cost_id`;

const toLine = ({
	made,
	invoiceId,
	number,
	clientName,
	supplier,
	hasReceipt,
	...row
}: LineRow): BankLine => ({
	...row,
	made: made === 1,
	invoice: invoiceId === null ? null : { id: invoiceId, number: number!, clientName: clientName! },
	cost:
		row.costId === null
			? null
			: { id: row.costId, supplier: supplier!, hasReceipt: hasReceipt === 1 }
});

/** All movements, the newest first. */
export function listBankLines(db: Database.Database): BankLine[] {
	const rows = db.prepare(`${SELECT} ORDER BY l.booked_on DESC, l.id DESC`).all() as LineRow[];
	return rows.map(toLine);
}

export function getBankLine(db: Database.Database, id: number): BankLine | undefined {
	const row = db.prepare(`${SELECT} WHERE l.id = ?`).get(id) as LineRow | undefined;
	return row && toLine(row);
}

/** The movement that paid a cost, when one is tied to it. */
export const bankLineOfCost = (db: Database.Database, costId: number) =>
	(db.prepare('SELECT id, booked_on AS date FROM bank_line WHERE cost_id = ?').get(costId) as
		{ id: number; date: IsoDate } | undefined) ?? null;

// ---------------------------------------------------------------------------
// Reading in

export type ImportFile = { name: string; statement: Statement };

export type ImportResult =
	| {
			ok: true;
			added: number;
			/** Movements that were read in before. */
			known: number;
			/** Movements of another account than the one Stuiver keeps. */
			otherAccount: number;
			iban: string;
	  }
	| { ok: false; reason: 'several-accounts' | 'other-account' | 'empty' };

/** The account whose movements are kept: that of what was read in before. */
export const bankIban = (db: Database.Database): string | null =>
	(db.prepare('SELECT iban FROM bank_line LIMIT 1').pluck().get() as string | undefined) ?? null;

type Known = {
	id: number;
	ref: string;
	counterIban: string;
	name: string;
	description: string;
	format: StatementFormat;
};

const sameText = (a: StatementLine, b: Known) =>
	a.counterIban === b.counterIban && a.name === b.name && a.description === b.description;

/**
 * Which lines of a file are new, and which movements that are there it holds. Movements of one day and amount are compared with what is
 * there, each of which can stand for one line of the file only, so that two equal
 * payments on one day stay two.
 * 1. The same number of the bank, in the same kind of file.
 * 2. The same kind of file and the same texts, where the bank gives no number.
 * 3. The same, with only the other side the same: a description can be worded differently
 *    from one download to the next, as between a Dutch and an English one.
 * 4. Another kind of file (CSV after CAMT): day and amount are all they surely share.
 */
function newLines(db: Database.Database, format: StatementFormat, lines: readonly StatementLine[]) {
	const find = db.prepare(
		`SELECT id, bank_ref AS ref, counter_iban AS counterIban, name, description, format
		 FROM bank_line WHERE iban = ? AND booked_on = ? AND amount = ?`
	);
	const used = new Set<number>();
	const pools = new Map<string, Known[]>();
	const pool = (line: StatementLine) => {
		const key = `${line.date} ${line.amount}`;
		let known = pools.get(key);
		if (!known) pools.set(key, (known = find.all(line.iban, line.date, line.amount) as Known[]));
		return known;
	};
	let left = [...lines];
	const pass = (fits: (line: StatementLine, known: Known) => boolean) => {
		left = left.filter((line) => {
			const match = pool(line).find((known) => !used.has(known.id) && fits(line, known));
			if (match) used.add(match.id);
			return !match;
		});
	};
	pass((line, known) => known.format === format && line.ref !== '' && known.ref === line.ref);
	pass(
		(line, known) =>
			known.format === format && (line.ref === '' || known.ref === '') && sameText(line, known)
	);
	pass(
		(line, known) =>
			known.format === format &&
			(line.ref === '' || known.ref === '') &&
			known.counterIban === line.counterIban &&
			known.name === line.name
	);
	pass(
		(line, known) =>
			known.format !== format && line.counterIban !== '' && known.counterIban === line.counterIban
	);
	pass((_line, known) => known.format !== format);
	return { fresh: left, seen: [...used] };
}

/** Whether a file that was read in before held exactly these movements. */
function sameAsBefore(db: Database.Database, lineIds: readonly number[]): boolean {
	const wanted = [...lineIds].sort((a, b) => a - b).join(',');
	return (
		db
			.prepare(
				`SELECT group_concat(line_id ORDER BY line_id) FROM bank_import_line GROUP BY import_id`
			)
			.pluck()
			.all() as string[]
	).includes(wanted);
}

const byDay = (balances: StatementBalance[]) =>
	[...balances].sort((a, b) => a.date.localeCompare(b.date));
const earliest = (balances: StatementBalance[]) => byDay(balances)[0];
const latest = (balances: StatementBalance[]) => byDay(balances).at(-1);

/** Reads in the movements of one or more files, all or nothing. */
export function importStatements(
	db: Database.Database,
	files: readonly ImportFile[]
): ImportResult {
	return db
		.transaction((): ImportResult => {
			const ibans = new Set(files.flatMap((file) => file.statement.lines.map((line) => line.iban)));
			if (ibans.size === 0) return { ok: false, reason: 'empty' };
			const kept = bankIban(db);
			const own = getCompany(db).iban.replace(/ /g, '').toUpperCase();
			const iban = kept ?? (ibans.has(own) ? own : ibans.size === 1 ? [...ibans][0]! : null);
			if (!iban) return { ok: false, reason: 'several-accounts' };
			if (!ibans.has(iban)) return { ok: false, reason: 'other-account' };

			const addImport = db.prepare(
				`INSERT INTO bank_import (file_name, format, imported_at, opening_date, opening_amount,
					closing_date, closing_amount) VALUES (?, ?, ?, ?, ?, ?, ?)`
			);
			const addLine = db.prepare(
				`INSERT INTO bank_line (format, iban, booked_on, amount, name, counter_iban,
					description, bank_ref)
				 VALUES (@format, @iban, @date, @amount, @name, @counterIban, @description, @ref)`
			);
			const hold = db.prepare('INSERT INTO bank_import_line (import_id, line_id) VALUES (?, ?)');
			let added = 0;
			let known = 0;
			let otherAccount = 0;
			for (const { name, statement } of files) {
				const mine = statement.lines.filter((line) => line.iban === iban);
				otherAccount += statement.lines.length - mine.length;
				const { fresh, seen } = newLines(db, statement.format, mine);
				known += seen.length;
				// The same file once more is not listed twice.
				if (mine.length === 0 || (fresh.length === 0 && sameAsBefore(db, seen))) continue;
				const balances = statement.balances.filter((balance) => balance.iban === iban);
				const opening = earliest(balances.filter((one) => one.moment === 'opening'));
				const closing = latest(balances.filter((one) => one.moment === 'closing'));
				const importId = addImport.run(
					name,
					statement.format,
					new Date().toISOString(),
					opening?.date ?? null,
					opening?.amount ?? null,
					closing?.date ?? null,
					closing?.amount ?? null
				).lastInsertRowid;
				// The oldest first, so that the ids run with the days.
				for (const line of [...fresh].sort((a, b) => a.date.localeCompare(b.date))) {
					const { lastInsertRowid } = addLine.run({ ...line, format: statement.format });
					hold.run(importId, lastInsertRowid);
				}
				for (const lineId of seen) hold.run(importId, lineId);
				added += fresh.length;
			}
			return { ok: true, added, known, otherAccount, iban };
		})
		.immediate();
}

export type BankImport = {
	id: number;
	fileName: string;
	importedAt: string;
	from: IsoDate;
	to: IsoDate;
	lines: number;
	/**
	 * Booked lines that no other file holds: those keep the file, since removing it would
	 * remove them.
	 */
	booked: number;
};

/** Whether a movement is booked and held by no other file than `importId`. */
const KEEPS = (importId: string) => `l.kind <> 'ignore' AND NOT EXISTS (
	SELECT 1 FROM bank_import_line o WHERE o.line_id = l.id AND o.import_id <> ${importId})`;

export function listImports(db: Database.Database): BankImport[] {
	return db
		.prepare(
			`SELECT i.id, i.file_name AS fileName, i.imported_at AS importedAt, MIN(l.booked_on) AS "from",
				MAX(l.booked_on) AS "to", COUNT(*) AS lines,
				COUNT(*) FILTER (WHERE ${KEEPS('i.id')}) AS booked
			 FROM bank_import i
			 JOIN bank_import_line h ON h.import_id = i.id
			 JOIN bank_line l ON l.id = h.line_id
			 GROUP BY i.id ORDER BY i.id DESC`
		)
		.all() as BankImport[];
}

/**
 * Removes a file that was read in by mistake, with the movements that no other file
 * holds. Not while one of those is booked.
 */
export function removeImport(db: Database.Database, id: number): boolean {
	return db
		.transaction(() => {
			const booked = db
				.prepare(
					`SELECT 1 FROM bank_import_line h JOIN bank_line l ON l.id = h.line_id
					 WHERE h.import_id = @id AND ${KEEPS('@id')}`
				)
				.get({ id });
			if (booked || db.prepare('DELETE FROM bank_import WHERE id = ?').run(id).changes === 0) {
				return false;
			}
			db.prepare(
				'DELETE FROM bank_line WHERE id NOT IN (SELECT line_id FROM bank_import_line)'
			).run();
			return true;
		})
		.immediate();
}

// ---------------------------------------------------------------------------
// Balances

export type Balance = { date: IsoDate; amount: Cents };

export function getOpening(db: Database.Database): Balance | null {
	return (
		(db.prepare('SELECT balance_on AS date, amount FROM bank_opening').get() as
			Balance | undefined) ?? null
	);
}

export function setOpening(db: Database.Database, opening: Balance | null): void {
	if (!opening) db.prepare('DELETE FROM bank_opening').run();
	else {
		db.prepare(
			`INSERT INTO bank_opening (id, balance_on, amount) VALUES (1, @date, @amount)
			 ON CONFLICT (id) DO UPDATE SET balance_on = excluded.balance_on, amount = excluded.amount`
		).run(opening);
	}
}

/** How the account stood before the first movement that was read in, according to the file. */
export function suggestedOpening(db: Database.Database): Balance | null {
	return (
		(db
			.prepare(
				`SELECT opening_date AS date, opening_amount AS amount FROM bank_import
				 WHERE opening_date IS NOT NULL ORDER BY opening_date LIMIT 1`
			)
			.get() as Balance | undefined) ?? null
	);
}

/** The latest balance the bank gave in a file. */
export function statementBalance(db: Database.Database): Balance | null {
	return (
		(db
			.prepare(
				`SELECT closing_date AS date, closing_amount AS amount FROM bank_import
				 WHERE closing_date IS NOT NULL ORDER BY closing_date DESC, id DESC LIMIT 1`
			)
			.get() as Balance | undefined) ?? null
	);
}

// ---------------------------------------------------------------------------
// Suggestions

export type Suggestions = {
	/** The likely invoices, the likeliest first. */
	invoices: (InvoiceCandidate & { reasons: Reason[] })[];
	/** Every invoice that can take this movement, to choose from. */
	otherInvoices: InvoiceCandidate[];
	costs: CostCandidate[];
};

/** Everything movements can be matched with, read once. */
export function candidates(db: Database.Database) {
	const invoices = listInvoices(db).filter((one) => one.status === 'issued' && !one.isCreditNote);
	const byId = new Map(invoices.map((one) => [one.id, one]));
	const recorded = (
		db
			.prepare(
				`SELECT id AS paymentId, invoice_id AS invoiceId, paid_on AS date, amount FROM payment
				 WHERE id NOT IN (SELECT payment_id FROM bank_line WHERE payment_id IS NOT NULL)`
			)
			.all() as { paymentId: number; invoiceId: number; date: IsoDate; amount: Cents }[]
	).map((payment) => ({
		...payment,
		number: byId.get(payment.invoiceId)!.number!,
		clientName: byId.get(payment.invoiceId)!.clientName
	}));
	const standing = invoices.map((one) => ({
		invoiceId: one.id,
		paymentId: null,
		number: one.number!,
		clientName: one.clientName,
		date: one.invoiceDate,
		open: openAmount(one),
		back: owedBack(one)
	}));
	const tied = new Set(
		db.prepare('SELECT cost_id FROM bank_line WHERE cost_id IS NOT NULL').pluck().all() as number[]
	);
	const costs: CostCandidate[] = listCosts(db)
		.filter((cost) => cost.paidWith === 'business' && !tied.has(cost.id))
		.map((cost) => ({
			costId: cost.id,
			supplier: cost.supplier,
			description: cost.description,
			total: cost.total,
			date: cost.date
		}));
	return { standing, recorded, costs };
}

export function suggest(line: BankLine, from: ReturnType<typeof candidates>): Suggestions {
	const incoming = line.amount > 0;
	// Money in pays what is open; money out gives back what a client paid too much.
	const possible: InvoiceCandidate[] = from.standing.flatMap(({ open, back, ...one }) => {
		const amount = incoming ? open : -back;
		return amount !== 0 ? [{ ...one, amount }] : [];
	});
	const recorded = from.recorded.filter(
		(payment) => Math.sign(payment.amount) === Math.sign(line.amount)
	);
	return {
		invoices: matchInvoices(line, [...possible, ...recorded]),
		otherInvoices: possible,
		costs: matchCosts(line, from.costs)
	};
}

// ---------------------------------------------------------------------------
// Saying what a movement is, and taking that back

export type DecideResult =
	{ ok: true } | { ok: false; reason: 'changed-meanwhile' | 'not-possible' | 'more-than-owed' };

export type Choice =
	/** A payment of an invoice, or money back to a client: a new payment is recorded. */
	| { kind: 'invoice'; invoiceId: number }
	/** A payment that was entered by hand before. */
	| { kind: 'recorded'; paymentId: number }
	/** A cost that was entered before. */
	| { kind: 'cost'; costId: number }
	| { kind: 'vat' | 'private' | 'ignore' };

const settle = (
	db: Database.Database,
	lineId: number,
	kind: BankKind,
	links: { paymentId?: number; costId?: number; made?: boolean } = {}
) => {
	db.prepare(
		`UPDATE bank_line SET kind = @kind, payment_id = @paymentId, cost_id = @costId, made = @made,
			decided_at = @now WHERE id = @lineId`
	).run({
		lineId,
		kind,
		paymentId: links.paymentId ?? null,
		costId: links.costId ?? null,
		made: links.made ? 1 : 0,
		now: new Date().toISOString()
	});
};

export function decide(db: Database.Database, lineId: number, choice: Choice): DecideResult {
	return db
		.transaction((): DecideResult => {
			const line = getBankLine(db, lineId);
			if (!line || line.kind !== null) return { ok: false, reason: 'changed-meanwhile' };
			const no = { ok: false, reason: 'not-possible' } as const;
			switch (choice.kind) {
				case 'invoice': {
					const result = addPayment(db, choice.invoiceId, {
						paidOn: line.date,
						amount: line.amount
					});
					if (!result.ok)
						return result.reason === 'more-than-owed'
							? { ok: false, reason: 'more-than-owed' }
							: no;
					settle(db, lineId, 'payment', { paymentId: result.id, made: true });
					break;
				}
				case 'recorded': {
					const found = db
						.prepare(
							`SELECT 1 FROM payment WHERE id = ? AND amount = ?
							 AND id NOT IN (SELECT payment_id FROM bank_line WHERE payment_id IS NOT NULL)`
						)
						.get(choice.paymentId, line.amount);
					if (!found) return no;
					settle(db, lineId, 'payment', { paymentId: choice.paymentId });
					break;
				}
				case 'cost': {
					const cost = getCost(db, choice.costId);
					const tied = db.prepare('SELECT 1 FROM bank_line WHERE cost_id = ?').get(choice.costId);
					if (!cost || tied || cost.paidWith !== 'business' || cost.total !== -line.amount)
						return no;
					settle(db, lineId, 'cost', { costId: cost.id });
					break;
				}
				default:
					settle(db, lineId, choice.kind);
			}
			return { ok: true };
		})
		.immediate();
}

/** Enters a new cost that this movement paid. Its amount is that of the movement. */
export function decideNewCost(
	db: Database.Database,
	lineId: number,
	cost: CostDetails,
	receipt: NewReceipt | null
): DecideResult {
	return db
		.transaction((): DecideResult => {
			const line = getBankLine(db, lineId);
			if (!line || line.kind !== null) return { ok: false, reason: 'changed-meanwhile' };
			if (cost.total !== -line.amount || cost.paidWith !== 'business') {
				return { ok: false, reason: 'not-possible' };
			}
			const costId = createCost(db, cost, receipt);
			settle(db, lineId, 'cost', { costId, made: true });
			return { ok: true };
		})
		.immediate();
}

/**
 * Takes a choice back. A payment or cost that was made from the line is removed with it;
 * one that was there before stays. `seen` is when the choice on the screen was made.
 */
export function undo(db: Database.Database, lineId: number, seen: string): boolean {
	return db
		.transaction(() => {
			const line = getBankLine(db, lineId);
			if (!line || line.kind === null || line.decidedAt !== seen) return false;
			db.prepare(
				`UPDATE bank_line SET kind = NULL, payment_id = NULL, cost_id = NULL, made = 0,
					decided_at = NULL WHERE id = ?`
			).run(lineId);
			if (line.made && line.paymentId !== null) {
				removePayment(db, line.invoice!.id, line.paymentId);
			}
			if (line.made && line.costId !== null) deleteCost(db, line.costId);
			return true;
		})
		.immediate();
}
