import type Database from 'better-sqlite3';
import type { CostDetails } from '../cost.ts';
import {
	matchCombination,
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
import { getInvoice, listInvoices, standingOf } from './invoices.ts';
import { addPayment, removePayment } from './payments.ts';

export type BankKind = 'payment' | 'cost' | 'vat' | 'private' | 'ignore';

export type BankPayment = {
	paymentId: number;
	invoiceId: number;
	number: string;
	clientName: string;
	amount: Cents;
	/** Whether the payment was made from this line. */
	made: boolean;
};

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
	/** The payments of invoices it stands for; several when one transfer paid several. */
	payments: BankPayment[];
	costId: number | null;
	/** Whether a payment or the cost was made from this line. */
	made: boolean;
	decidedAt: string | null;
	cost: { id: number; supplier: string; hasReceipt: boolean } | null;
};

type LineRow = Omit<BankLine, 'made' | 'payments' | 'cost'> & {
	made: number;
	supplier: string | null;
	hasReceipt: number;
};

const SELECT = `SELECT l.id, l.iban, l.booked_on AS date, l.amount, l.name,
		l.counter_iban AS counterIban, l.description, l.kind, l.cost_id AS costId, l.made,
		l.decided_at AS decidedAt, c.supplier,
		EXISTS (SELECT 1 FROM cost_receipt r WHERE r.cost_id = l.cost_id) AS hasReceipt
	FROM bank_line l
	LEFT JOIN cost c ON c.id = l.cost_id`;

/** The payments of one line, or of all of them. */
function paymentsByLine(db: Database.Database, lineId?: number): Map<number, BankPayment[]> {
	const rows = db
		.prepare(
			`SELECT b.line_id AS lineId, b.made, p.id AS paymentId, p.amount, i.id AS invoiceId,
				i.number, json_extract(i.buyer, '$.name') AS clientName
			 FROM bank_payment b
			 JOIN payment p ON p.id = b.payment_id
			 JOIN invoice i ON i.id = p.invoice_id
			 ${lineId === undefined ? '' : 'WHERE b.line_id = ?'}
			 ORDER BY i.number, p.id`
		)
		.all(...(lineId === undefined ? [] : [lineId])) as (Omit<BankPayment, 'made'> & {
		lineId: number;
		made: number;
	})[];
	const byLine = new Map<number, BankPayment[]>();
	for (const { lineId, made, ...payment } of rows) {
		const list = byLine.get(lineId) ?? [];
		list.push({ ...payment, made: made === 1 });
		byLine.set(lineId, list);
	}
	return byLine;
}

const toLine = (
	{ made, supplier, hasReceipt, ...row }: LineRow,
	payments: BankPayment[] = []
): BankLine => ({
	...row,
	payments,
	made: made === 1 || payments.some((payment) => payment.made),
	cost:
		row.costId === null
			? null
			: { id: row.costId, supplier: supplier!, hasReceipt: hasReceipt === 1 }
});

/** All movements, the newest first. */
export function listBankLines(db: Database.Database): BankLine[] {
	const rows = db.prepare(`${SELECT} ORDER BY l.booked_on DESC, l.id DESC`).all() as LineRow[];
	const payments = paymentsByLine(db);
	return rows.map((row) => toLine(row, payments.get(row.id)));
}

export function getBankLine(db: Database.Database, id: number): BankLine | undefined {
	const row = db.prepare(`${SELECT} WHERE l.id = ?`).get(id) as LineRow | undefined;
	return row && toLine(row, paymentsByLine(db, id).get(id));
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
			/** Movements of accounts that are not the business's. */
			otherAccount: number;
			iban: string;
	  }
	| { ok: false; reason: 'several-accounts' | 'other-account' | 'empty' };

/** The accounts whose movements were read in, the first one first. */
export const bankIbans = (db: Database.Database): string[] =>
	db.prepare('SELECT iban FROM bank_line GROUP BY iban ORDER BY MIN(id)').pluck().all() as string[];

const ownIban = (db: Database.Database) => getCompany(db).iban.replace(/ /g, '').toUpperCase();

/**
 * The account in use: the business IBAN once something of it was read in, and until then
 * that of the latest movement.
 */
export function currentIban(db: Database.Database): string | null {
	const own = ownIban(db);
	if (bankIbans(db).includes(own)) return own;
	return (
		(db.prepare('SELECT iban FROM bank_line ORDER BY id DESC LIMIT 1').pluck().get() as
			string | undefined) ?? null
	);
}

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
			// The accounts read in before stay welcome, and the business IBAN is added to them
			// when the owner moves to another account.
			const kept = bankIbans(db);
			const own = ownIban(db);
			let accounts = [...ibans].filter((iban) => iban === own || kept.includes(iban));
			if (kept.length === 0 && accounts.length === 0) {
				if (ibans.size > 1) return { ok: false, reason: 'several-accounts' };
				accounts = [...ibans];
			}
			if (accounts.length === 0) return { ok: false, reason: 'other-account' };
			const iban = accounts.includes(own) ? own : accounts[0]!;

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
				otherAccount += statement.lines.filter((line) => !accounts.includes(line.iban)).length;
				// A file with two accounts is listed for each: every one has balances of its own.
				for (const account of accounts) {
					const mine = statement.lines.filter((line) => line.iban === account);
					const { fresh, seen } = newLines(db, statement.format, mine);
					known += seen.length;
					// The same file once more is not listed twice.
					if (mine.length === 0 || (fresh.length === 0 && sameAsBefore(db, seen))) continue;
					const balances = statement.balances.filter((balance) => balance.iban === account);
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
	iban: string;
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
				MAX(l.booked_on) AS "to", COUNT(*) AS lines, MIN(l.iban) AS iban,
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

/** The balances of the files of one account. */
const OF_ACCOUNT = `EXISTS (SELECT 1 FROM bank_import_line h JOIN bank_line l ON l.id = h.line_id
	WHERE h.import_id = bank_import.id AND l.iban = ?)`;

/**
 * How the account stood before the first movement that was read in, according to the file.
 * Of the account that was read in first: a later one took over its money.
 */
export function suggestedOpening(db: Database.Database): Balance | null {
	return (
		(db
			.prepare(
				`SELECT opening_date AS date, opening_amount AS amount FROM bank_import
				 WHERE opening_date IS NOT NULL AND ${OF_ACCOUNT} ORDER BY opening_date LIMIT 1`
			)
			.get(bankIbans(db)[0] ?? '') as Balance | undefined) ?? null
	);
}

/** The latest balance the bank gave in a file of the account in use. */
export function statementBalance(db: Database.Database): Balance | null {
	return (
		(db
			.prepare(
				`SELECT closing_date AS date, closing_amount AS amount FROM bank_import
				 WHERE closing_date IS NOT NULL AND ${OF_ACCOUNT}
				 ORDER BY closing_date DESC, id DESC LIMIT 1`
			)
			.get(currentIban(db) ?? '') as Balance | undefined) ?? null
	);
}

// ---------------------------------------------------------------------------
// Suggestions

export type Suggestions = {
	/** The likely invoices, the likeliest first. */
	invoices: (InvoiceCandidate & { reasons: Reason[] })[];
	/** Every invoice that can take this movement, to choose from. */
	otherInvoices: InvoiceCandidate[];
	/** Several invoices that add up to this movement, when that is the likely story. */
	combination: InvoiceCandidate[] | null;
	/** The payments entered by hand that this movement can be, alone or with others. */
	recorded: InvoiceCandidate[];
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
				 WHERE id NOT IN (SELECT payment_id FROM bank_payment)`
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
		combination: matchCombination(line, [...possible, ...recorded]),
		recorded: recorded.filter((payment) => Math.abs(payment.amount) <= Math.abs(line.amount)),
		costs: matchCosts(line, from.costs)
	};
}

// ---------------------------------------------------------------------------
// Saying what a movement is, and taking that back

/** An invoice that would get more than is open on it. */
export type Over = { number: string; open: Cents; amount: Cents };

export type DecideResult =
	| { ok: true }
	| {
			ok: false;
			reason: 'changed-meanwhile' | 'not-possible' | 'more-than-owed' | 'does-not-add-up';
	  }
	/** Booked only when asked again with `confirm` as `over`. */
	| { ok: false; reason: 'more-than-open'; over: Over[]; confirm: string };

/** A share of a movement: a new payment of an invoice, or one that was entered by hand. */
export type Part = { invoiceId: number; amount: Cents } | { paymentId: number };

export type Choice =
	/**
	 * A payment of an invoice, or money back to a client: a new payment of the whole line.
	 * `over` says that the owner saw it is more than is open (see DecideResult).
	 */
	| { kind: 'invoice'; invoiceId: number; over?: string }
	/** A payment that was entered by hand before. */
	| { kind: 'recorded'; paymentId: number }
	/** One transfer for several invoices. The parts add up to the line. */
	| { kind: 'split'; parts: Part[]; over?: string }
	/** A cost that was entered before. */
	| { kind: 'cost'; costId: number }
	| { kind: 'vat' | 'private' | 'ignore' };

const settle = (
	db: Database.Database,
	lineId: number,
	kind: BankKind,
	links: { costId?: number; made?: boolean } = {}
) => {
	db.prepare(
		`UPDATE bank_line SET kind = @kind, cost_id = @costId, made = @made, decided_at = @now
		 WHERE id = @lineId`
	).run({
		lineId,
		kind,
		costId: links.costId ?? null,
		made: links.made ? 1 : 0,
		now: new Date().toISOString()
	});
};

/** Takes back what was done so far in the transaction, and says why. */
class Refused extends Error {
	readonly result: DecideResult;
	constructor(result: DecideResult) {
		super('refused');
		this.result = result;
	}
}

/** Ties a movement to the payments of its parts, making those that are not there yet. */
function book(
	db: Database.Database,
	line: BankLine,
	parts: readonly Part[],
	confirmed: string | undefined
): DecideResult {
	const no = { ok: false, reason: 'not-possible' } as const;
	const made: { invoiceId: number; amount: Cents }[] = [];
	const tied: number[] = [];
	const over: (Over & { invoiceId: number })[] = [];
	const find = db
		.prepare(
			`SELECT amount FROM payment WHERE id = ?
			 AND id NOT IN (SELECT payment_id FROM bank_payment)`
		)
		.pluck();
	let sum = 0;
	for (const part of parts) {
		let amount: Cents;
		if ('paymentId' in part) {
			const found = find.get(part.paymentId) as Cents | undefined;
			if (found === undefined || tied.includes(part.paymentId)) return no;
			tied.push(part.paymentId);
			amount = found;
		} else {
			const invoice = getInvoice(db, part.invoiceId);
			if (invoice?.status !== 'issued' || invoice.creditFor) return no;
			if (made.some((one) => one.invoiceId === part.invoiceId)) return no;
			made.push(part);
			amount = part.amount;
			const open = openAmount(standingOf(invoice));
			// Money back is never more than is owed: addPayment refuses that.
			if (amount > 0 && amount > open) {
				over.push({ invoiceId: part.invoiceId, number: invoice.number!, open, amount });
			}
		}
		if (!Number.isSafeInteger(amount) || Math.sign(amount) !== Math.sign(line.amount)) return no;
		sum += amount;
	}
	if (sum !== line.amount) return { ok: false, reason: 'does-not-add-up' };

	// Names what is too much, so that a yes holds only for what was on the screen.
	const confirm = over
		.map((one) => `${one.invoiceId}:${one.amount - one.open}`)
		.sort()
		.join(',');
	if (confirm && confirmed !== confirm) {
		return {
			ok: false,
			reason: 'more-than-open',
			over: over.map(({ number, open, amount }) => ({ number, open, amount })),
			confirm
		};
	}

	const tie = db.prepare('INSERT INTO bank_payment (payment_id, line_id, made) VALUES (?, ?, ?)');
	for (const { invoiceId, amount } of made) {
		const result = addPayment(db, invoiceId, { paidOn: line.date, amount });
		if (!result.ok) {
			throw new Refused(
				result.reason === 'more-than-owed' ? { ok: false, reason: 'more-than-owed' } : no
			);
		}
		tie.run(result.id, line.id, 1);
	}
	for (const paymentId of tied) tie.run(paymentId, line.id, 0);
	settle(db, line.id, 'payment');
	return { ok: true };
}

export function decide(db: Database.Database, lineId: number, choice: Choice): DecideResult {
	const run = db.transaction((): DecideResult => {
		const line = getBankLine(db, lineId);
		if (!line || line.kind !== null) return { ok: false, reason: 'changed-meanwhile' };
		const no = { ok: false, reason: 'not-possible' } as const;
		switch (choice.kind) {
			case 'invoice':
				return book(db, line, [{ invoiceId: choice.invoiceId, amount: line.amount }], choice.over);
			case 'recorded':
				return book(db, line, [{ paymentId: choice.paymentId }], undefined);
			case 'split':
				return book(db, line, choice.parts, choice.over);
			case 'cost': {
				const cost = getCost(db, choice.costId);
				const tied = db.prepare('SELECT 1 FROM bank_line WHERE cost_id = ?').get(choice.costId);
				if (!cost || tied || cost.paidWith !== 'business' || cost.total !== -line.amount) return no;
				settle(db, lineId, 'cost', { costId: cost.id });
				break;
			}
			default:
				settle(db, lineId, choice.kind);
		}
		return { ok: true };
	});
	try {
		return run.immediate();
	} catch (error) {
		if (error instanceof Refused) return error.result;
		throw error;
	}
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
 * Takes a choice back. Payments and a cost that were made from the line are removed with
 * it; those that were there before stay. `seen` is when the choice on the screen was made.
 */
export function undo(db: Database.Database, lineId: number, seen: string): boolean {
	return db
		.transaction(() => {
			const line = getBankLine(db, lineId);
			if (!line || line.kind === null || line.decidedAt !== seen) return false;
			db.prepare(
				`UPDATE bank_line SET kind = NULL, cost_id = NULL, made = 0, decided_at = NULL
				 WHERE id = ?`
			).run(lineId);
			// Untied first, so that removing a payment says nothing about the line any more.
			db.prepare('DELETE FROM bank_payment WHERE line_id = ?').run(lineId);
			for (const payment of line.payments) {
				if (payment.made) removePayment(db, payment.invoiceId, payment.paymentId);
			}
			if (line.made && line.costId !== null) deleteCost(db, line.costId);
			return true;
		})
		.immediate();
}
