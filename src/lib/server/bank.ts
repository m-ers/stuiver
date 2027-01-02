import type Database from 'better-sqlite3';
import type { CostDetails } from '../cost.ts';
import { nearEnough, pairedTransfers, type TransferSide } from '../bank/transfer.ts';
import {
	likelyCosts,
	matchCombination,
	matchCosts,
	matchInvoices,
	matchReturns,
	namesAlike,
	type CostCandidate,
	type InvoiceCandidate,
	type Reason
} from '../bank/match.ts';
import { propose, type Proposal } from '../bank/propose.ts';
import type {
	Statement,
	StatementBalance,
	StatementFormat,
	StatementLine
} from '../bank/statement.ts';
import type { IsoDate } from '../dates.ts';
import { openAmount, owedBack, type Over } from '../invoice.ts';
import type { Cents } from '../money.ts';
import { periodKey, type Period } from '../vat-period.ts';
import {
	companyIban,
	ensureAccount,
	listAccounts,
	markTransfers,
	removeAccount,
	hasNoLines,
	type Balance,
	type BankAccount
} from './bank-accounts.ts';
import { createCost, getCost, listCosts, deleteCost, type NewReceipt } from './costs.ts';
import { getInvoice, listInvoices, standingOf } from './invoices.ts';
import { addPayment, removePayment } from './payments.ts';
import { returnsWithoutBank } from './vat-returns.ts';

export type BankKind = 'payment' | 'cost' | 'vat' | 'private' | 'transfer' | 'ignore';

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
	/** The other account of a transfer between accounts of the business. */
	transferAccountId: number | null;
	/** The VAT return it paid, or that it is the refund of: "2026-4". */
	vatPeriod: string | null;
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
		l.transfer_account_id AS transferAccountId, l.vat_period AS vatPeriod,
		l.decided_at AS decidedAt, COALESCE(ct.name, c.supplier) AS supplier,
		EXISTS (SELECT 1 FROM cost_receipt r WHERE r.cost_id = l.cost_id) AS hasReceipt
	FROM bank_line l
	LEFT JOIN cost c ON c.id = l.cost_id
	LEFT JOIN client ct ON ct.id = c.contact_id`;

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

/** How many movements still have to be looked at. */
export const countOpenLines = (db: Database.Database): number =>
	db.prepare('SELECT COUNT(*) FROM bank_line WHERE kind IS NULL').pluck().get() as number;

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
			/** Movements seen to be transfers between accounts of the business. */
			transfers: number;
	  }
	/** Nothing is read in before the owner says whether these are accounts of the business. */
	| { ok: false; reason: 'unknown-account'; ibans: string[] }
	| { ok: false; reason: 'none-business' | 'empty' };

/** What the owner said of an IBAN that was not known. */
export type AccountAnswers = ReadonlyMap<string, { business: boolean; name?: string }>;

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
	files: readonly ImportFile[],
	answers: AccountAnswers = new Map()
): ImportResult {
	return db
		.transaction((): ImportResult => {
			const ibans = [
				...new Set(files.flatMap((file) => file.statement.lines.map((line) => line.iban)))
			];
			if (ibans.length === 0) return { ok: false, reason: 'empty' };
			const own = companyIban(db);
			const kept = new Set(listAccounts(db).map((account) => account.iban));
			const isKnown = (iban: string) => iban === own || kept.has(iban);
			const unknown = ibans.filter((iban) => !isKnown(iban) && !answers.has(iban));
			if (unknown.length > 0) return { ok: false, reason: 'unknown-account', ibans: unknown };
			const accounts = ibans.filter((iban) => isKnown(iban) || answers.get(iban)!.business);
			if (accounts.length === 0) return { ok: false, reason: 'none-business' };
			// That of the business details first: it is the first account of a new installation.
			accounts.sort((a, b) => Number(b === own) - Number(a === own));
			const newAccounts = accounts.filter((iban) => !kept.has(iban));
			for (const iban of newAccounts) ensureAccount(db, iban, answers.get(iban)?.name);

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
			const addedIds: number[] = [];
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
						addedIds.push(Number(lastInsertRowid));
					}
					for (const lineId of seen) hold.run(importId, lineId);
				}
			}
			const transfers = markTransfers(db, { lineIds: addedIds, ibans: newAccounts });
			return { ok: true, added: addedIds.length, known, otherAccount, transfers };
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

/**
 * Whether a movement is booked and held by no other file than `importId`. A transfer makes
 * nothing elsewhere, so it can go with its file.
 */
const KEEPS = (importId: string) => `l.kind NOT IN ('ignore', 'transfer') AND NOT EXISTS (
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
			const ibans = db
				.prepare(
					`SELECT DISTINCT l.iban FROM bank_import_line h JOIN bank_line l ON l.id = h.line_id
					 WHERE h.import_id = ?`
				)
				.pluck()
				.all(id) as string[];
			if (booked || db.prepare('DELETE FROM bank_import WHERE id = ?').run(id).changes === 0) {
				return false;
			}
			db.prepare(
				'DELETE FROM bank_line WHERE id NOT IN (SELECT line_id FROM bank_import_line)'
			).run();
			// An account that only came with this file, such as one read in by mistake.
			const pointedAt = db.prepare('SELECT 1 FROM bank_line WHERE transfer_account_id = ?');
			for (const account of listAccounts(db)) {
				if (!ibans.includes(account.iban) || account.name || account.opening) continue;
				if (hasNoLines(db, account.id) && !pointedAt.get(account.id)) removeAccount(db, account.id);
			}
			return true;
		})
		.immediate();
}

// ---------------------------------------------------------------------------
// Balances according to the bank

/** The balances of the files of one account. */
const OF_ACCOUNT = `EXISTS (SELECT 1 FROM bank_import_line h JOIN bank_line l ON l.id = h.line_id
	WHERE h.import_id = bank_import.id AND l.iban = ?)`;

/** How an account stood before the first movement that was read in, according to the file. */
export function suggestedOpening(db: Database.Database, iban: string): Balance | null {
	return (
		(db
			.prepare(
				`SELECT opening_date AS date, opening_amount AS amount FROM bank_import
				 WHERE opening_date IS NOT NULL AND ${OF_ACCOUNT} ORDER BY opening_date LIMIT 1`
			)
			.get(iban) as Balance | undefined) ?? null
	);
}

/** The latest balance the bank gave in a file of an account. */
export function statementBalance(db: Database.Database, iban: string): Balance | null {
	return (
		(db
			.prepare(
				`SELECT closing_date AS date, closing_amount AS amount FROM bank_import
				 WHERE closing_date IS NOT NULL AND ${OF_ACCOUNT}
				 ORDER BY closing_date DESC, id DESC LIMIT 1`
			)
			.get(iban) as Balance | undefined) ?? null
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
	/** The costs of this amount that there is a further reason for, the likeliest first. */
	costs: CostCandidate[];
	/** The filed VAT returns of exactly this amount. */
	returns: Period[];
	/** The other costs of this amount. */
	otherCosts: CostCandidate[];
	/** The account of the business this movement went to or came from, when that shows. */
	transfer: BankAccount | null;
};

/**
 * The other account of the business that a movement is a transfer with: the one on the
 * other side, or the one that shows the same amount going the other way and waits for this.
 */
function transferOf(
	line: BankLine,
	accounts: readonly BankAccount[],
	waiting: readonly TransferSide[]
): BankAccount | null {
	const mine = accounts.find((account) => account.iban === line.iban);
	const others = accounts.filter((account) => account !== mine);
	const named = others.find((account) => account.iban === line.counterIban && account.iban !== '');
	if (named) return named;
	// A named other side that is not the business's is no transfer.
	if (line.counterIban) return null;
	const side = waiting.find(
		(one) =>
			one.other === mine?.id && one.amount === -line.amount && nearEnough(one.date, line.date)
	);
	return others.find((account) => account.id === side?.account) ?? null;
}

/** The sides of transfers whose other side is not there yet. */
function waitingTransfers(db: Database.Database): TransferSide[] {
	const sides = db
		.prepare(
			`SELECT l.id, l.booked_on AS date, l.amount, a.id AS account,
				l.transfer_account_id AS other
			 FROM bank_line l JOIN bank_account a ON a.iban = l.iban
			 WHERE l.kind = 'transfer'`
		)
		.all() as TransferSide[];
	const paired = pairedTransfers(sides);
	return sides.filter((one) => !paired.has(one.id));
}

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
			date: cost.date,
			...(cost.invoice && {
				number: cost.invoice.number,
				until: cost.invoice.paidDate ?? cost.invoice.dueDate,
				open: cost.invoice.paidDate === null
			})
		}));
	const accounts = listAccounts(db);
	const returns = returnsWithoutBank(db);
	return { standing, recorded, costs, returns, accounts, waiting: waitingTransfers(db) };
}

type Candidates = ReturnType<typeof candidates>;

/** What is open on invoices above zero, what is owed back on them below it. */
const amountsOf = ({ standing }: Candidates): InvoiceCandidate[] =>
	standing.flatMap(({ open, back, ...one }) => [
		...(open > 0 ? [{ ...one, amount: open }] : []),
		...(back > 0 ? [{ ...one, amount: -back }] : [])
	]);

/** What a movement most likely is. */
export type LineProposal =
	| Proposal
	| { kind: 'transfer'; account: BankAccount; certain: false }
	| { kind: 'vat'; period: Period; certain: false };

/** What each open movement most likely is, worked out for all of them together. */
export function proposalsFor(
	lines: readonly BankLine[],
	from: Candidates
): Map<number, LineProposal> {
	const found = new Map<number, LineProposal>();
	const open = lines.filter((line) => line.kind === null);
	for (const line of open) {
		const account = transferOf(line, from.accounts, from.waiting);
		if (account) found.set(line.id, { kind: 'transfer', account, certain: false });
	}
	const proposed = propose(
		open.filter((line) => !found.has(line.id)),
		{
			invoices: [...amountsOf(from), ...from.recorded],
			costs: from.costs,
			numbers: from.standing.map((one) => one.number)
		}
	);
	for (const [id, proposal] of proposed) found.set(id, proposal);
	// A VAT return comes last: a round amount can be that of a return by chance, and a name or
	// a number says more. What one movement paid is not proposed for the next.
	const returns = [...from.returns];
	for (const line of open.toSorted((a, b) => a.date.localeCompare(b.date) || a.id - b.id)) {
		const other = found.get(line.id);
		const guess = other?.kind === 'cost' && matchCosts(line, [other.cost])[0]?.reasons.length === 0;
		if (other && !guess) continue;
		const [period] = matchReturns(line, returns);
		if (!period) continue;
		returns.splice(returns.indexOf(period), 1);
		found.set(line.id, { kind: 'vat', period, certain: false });
	}
	return found;
}

/** When none is certain: more costs than this that are as likely go with the others. */
const MOST_COSTS = 3;

/** `proposal` is what the movement most likely is among all that are open: it goes first. */
export function suggest(line: BankLine, from: Candidates, proposal?: LineProposal): Suggestions {
	const sameWay = (one: InvoiceCandidate) => Math.sign(one.amount) === Math.sign(line.amount);
	// Money in pays what is open; money out gives back what a client paid too much.
	const possible = amountsOf(from).filter(sameWay);
	const recorded = from.recorded.filter(sameWay);
	const first = <T>(list: readonly T[], is: (one: T) => boolean) => [
		...list.filter(is),
		...list.filter((one) => !is(one))
	];
	const found = matchCosts(line, from.costs);
	const isProposed = (cost: CostCandidate) =>
		proposal?.kind === 'cost' && proposal.cost.costId === cost.costId;
	// Next to what is certain the others are no choice. One that only has about the day may
	// be what another movement paid, so that one is here only when it is proposed.
	const likely = proposal?.certain
		? []
		: likelyCosts(found).filter((one) => one.reasons.length > 0);
	const costs = first(
		found.filter((one) => isProposed(one) || likely.includes(one)),
		isProposed
	).slice(0, MOST_COSTS);
	return {
		invoices: first(
			matchInvoices(line, [...possible, ...recorded]),
			(one) =>
				proposal?.kind === 'invoice' &&
				proposal.invoice.invoiceId === one.invoiceId &&
				proposal.invoice.paymentId === one.paymentId
		),
		otherInvoices: possible,
		combination:
			proposal?.kind === 'invoices'
				? proposal.invoices
				: matchCombination(line, [...possible, ...recorded]),
		recorded: recorded.filter((payment) => Math.abs(payment.amount) <= Math.abs(line.amount)),
		costs,
		returns: matchReturns(line, from.returns),
		otherCosts: found.filter((cost) => !costs.includes(cost)),
		transfer: transferOf(line, from.accounts, from.waiting)
	};
}

/** What an open movement can be, with first what the list says of it. */
export function suggestionsFor(db: Database.Database, line: BankLine) {
	const from = candidates(db);
	// The other open movements count as well: what one of those paid is not proposed here.
	const proposal = proposalsFor(listBankLines(db), from).get(line.id);
	return { proposal, found: suggest(line, from, proposal) };
}

// ---------------------------------------------------------------------------
// Saying what a movement is, and taking that back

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
	/** Money to or from another account of the business. */
	| { kind: 'transfer'; accountId: number }
	/** VAT paid or received; with the return it was for, when that is known. */
	| { kind: 'vat'; period?: string }
	| { kind: 'private' | 'ignore' };

const settle = (
	db: Database.Database,
	lineId: number,
	kind: BankKind,
	links: { costId?: number; transferAccountId?: number; vatPeriod?: string; made?: boolean } = {}
) => {
	db.prepare(
		`UPDATE bank_line SET kind = @kind, cost_id = @costId,
			transfer_account_id = @transferAccountId, vat_period = @vatPeriod, made = @made,
			decided_at = @now
		 WHERE id = @lineId`
	).run({
		lineId,
		kind,
		costId: links.costId ?? null,
		transferAccountId: links.transferAccountId ?? null,
		vatPeriod: links.vatPeriod ?? null,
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
				const owed = owedBack(standingOf(invoice));
				over.push({
					invoiceId: part.invoiceId,
					number: invoice.number!,
					open,
					amount,
					...(owed > 0 && { owed })
				});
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
			over: over.map(({ invoiceId: _, ...one }) => one),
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
			case 'transfer': {
				const account = listAccounts(db).find((one) => one.id === choice.accountId);
				if (!account || account.iban === line.iban) return no;
				settle(db, lineId, 'transfer', { transferAccountId: account.id });
				break;
			}
			case 'vat': {
				const { period } = choice;
				const fits = matchReturns(line, returnsWithoutBank(db)).some(
					(one) => periodKey(one) === period
				);
				if (period !== undefined && !fits) return no;
				settle(db, lineId, 'vat', { vatPeriod: period });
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

/**
 * Books several choices in one go. One that is not possible any more is left open, and
 * does not stop the others.
 */
export function decideAll(
	db: Database.Database,
	choices: ReadonlyMap<number, Choice>
): { booked: number; refused: number[] } {
	return db
		.transaction(() => {
			const refused = [...choices]
				.filter(([lineId, choice]) => !decide(db, lineId, choice).ok)
				.map(([lineId]) => lineId);
			return { booked: choices.size - refused.length, refused };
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
 * Takes a choice back. Payments and a cost that were made from the line are removed with
 * it; those that were there before stay. `seen` is when the choice on the screen was made.
 */
export function undo(db: Database.Database, lineId: number, seen: string): boolean {
	return db
		.transaction(() => {
			const line = getBankLine(db, lineId);
			if (!line || line.kind === null || line.decidedAt !== seen) return false;
			db.prepare(
				`UPDATE bank_line SET kind = NULL, cost_id = NULL, transfer_account_id = NULL,
					vat_period = NULL, made = 0, decided_at = NULL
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
