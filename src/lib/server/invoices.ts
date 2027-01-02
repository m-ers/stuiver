import type Database from 'better-sqlite3';
import type { ClientDetails } from '../client.ts';
import type { Company, VatScheme } from '../company.ts';
import { addDays, yearOf, type IsoDate } from '../dates.ts';
import {
	deliveryDateOf,
	fitVat,
	mixedSchemes,
	issueBlockers,
	totalsOf,
	type Blocker,
	type DraftInput,
	type Invoice,
	type InvoiceSummary,
	type LineItem,
	type Payment,
	type Standing,
	paymentsSeen
} from '../invoice.ts';
import { followingPeriod } from '../vat-period.ts';
import { formatInvoiceNumber, nextInvoiceNumber, parseInvoiceNumber } from '../invoice-number.ts';
import type { Cents } from '../money.ts';
import { hasRules } from '../tax/rules/index.ts';
import { SALE_VAT_KINDS, type InvoiceTotals, type SaleVat, type VatGroup } from '../tax/vat.ts';
import { currentLogo } from './logo.ts';
import { getClient } from './clients.ts';
import { getCompany, vatSchemeOn, vatSchemes } from './company.ts';

type InvoiceRow = {
	id: number;
	client_id: number;
	status: 'draft' | 'issued';
	number: string | null;
	invoice_date: IsoDate;
	delivery_date: IsoDate;
	due_date: IsoDate | null;
	credit_for_id: number | null;
	revision: number;
	reference: string;
	note: string;
	seller: string | null;
	buyer: string | null;
	subtotal: Cents | null;
	vat_total: Cents | null;
	total: Cents | null;
};

type LineRow = {
	description: string;
	quantity: number;
	unit_price: Cents;
	vat: SaleVat;
	period_from: IsoDate | '';
	period_to: IsoDate | '';
};

const nowText = () => new Date().toISOString();

function readLines(db: Database.Database, invoiceId: number): LineItem[] {
	const rows = db
		.prepare(
			`SELECT description, quantity, unit_price, vat, period_from, period_to FROM invoice_line
			 WHERE invoice_id = ? ORDER BY position`
		)
		.all(invoiceId) as LineRow[];
	return rows.map((row) => ({
		description: row.description,
		quantity: row.quantity,
		unitPrice: row.unit_price,
		vat: row.vat,
		...(row.period_from && { period: { from: row.period_from, to: row.period_to } })
	}));
}

function writeLines(db: Database.Database, invoiceId: number, lines: readonly LineItem[]): void {
	db.prepare('DELETE FROM invoice_line WHERE invoice_id = ?').run(invoiceId);
	const insert = db.prepare(
		`INSERT INTO invoice_line (invoice_id, position, description, quantity, unit_price, vat,
			period_from, period_to)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
	);
	lines.forEach((line, index) => {
		const { from = '', to = '' } = line.period ?? {};
		const { description, quantity, unitPrice, vat } = line;
		insert.run(invoiceId, index + 1, description, quantity, unitPrice, vat, from, to);
	});
}

/** The totals of an issued invoice, as they were stored with it. */
function storedTotals(db: Database.Database, row: InvoiceRow): InvoiceTotals {
	const groups = db
		.prepare('SELECT kind, percent, rate, base, amount FROM invoice_vat WHERE invoice_id = ?')
		.all(row.id) as VatGroup[];
	groups.sort((a, b) => SALE_VAT_KINDS.indexOf(a.kind) - SALE_VAT_KINDS.indexOf(b.kind));
	return { subtotal: row.subtotal!, vat: groups, vatTotal: row.vat_total!, total: row.total! };
}

type Parts = Pick<Invoice, 'seller' | 'buyer' | 'lines' | 'dueDate' | 'totals'>;

/**
 * Puts an invoice together from what is known today: your details, those of the client,
 * the day to pay by and the amounts.
 *
 * The kinds of VAT on the lines belong to a VAT scheme. A draft follows the scheme of the
 * business on its day of supply. An issued invoice keeps the scheme it was issued under, and a
 * credit note that of the invoice it corrects, whatever the business changed to since.
 * A credit note is also added up with the VAT rates of the year of that invoice.
 */
function compose(
	db: Database.Database,
	input: Pick<DraftInput, 'clientId' | 'invoiceDate' | 'deliveryDate' | 'lines'>,
	creditFor: Invoice['creditFor'],
	issuedUnder?: VatScheme
): Parts {
	const company = getCompany(db);
	const vatScheme = creditFor?.vatScheme ?? issuedUnder ?? vatSchemeOn(db, input.deliveryDate);
	const logo = currentLogo(db);
	const seller = { ...company, vatScheme, ...(logo && { logoId: logo.id, logoSize: logo.size }) };
	const { id: _id, ...buyer } = getClient(db, input.clientId)!;
	const lines = creditFor
		? input.lines
		: input.lines.map((line) => ({ ...line, vat: fitVat(line.vat, vatScheme) }));
	return {
		seller,
		buyer,
		lines,
		dueDate: addDays(input.invoiceDate, buyer.paymentTermDays ?? seller.paymentTermDays),
		totals: totalsOf(lines, creditFor?.invoiceDate ?? input.invoiceDate)
	};
}

function readPayments(db: Database.Database, invoiceId: number): Payment[] {
	return db
		.prepare(
			`SELECT id, paid_on AS paidOn, amount FROM payment WHERE invoice_id = ?
			 ORDER BY paid_on, id`
		)
		.all(invoiceId) as Payment[];
}

function toInvoice(db: Database.Database, row: InvoiceRow): Invoice {
	let creditFor: Invoice['creditFor'] = null;
	if (row.credit_for_id !== null) {
		const original = db
			.prepare(
				`SELECT id, number, invoice_date, total, json_extract(seller, '$.vatScheme') AS scheme
				 FROM invoice WHERE id = ?`
			)
			.get(row.credit_for_id) as {
			id: number;
			number: string;
			invoice_date: IsoDate;
			total: Cents;
			scheme: VatScheme;
		};
		creditFor = {
			id: original.id,
			number: original.number,
			invoiceDate: original.invoice_date,
			total: original.total,
			vatScheme: original.scheme,
			vat: db
				.prepare('SELECT kind, base FROM invoice_vat WHERE invoice_id = ?')
				.all(original.id) as { kind: SaleVat; base: Cents }[]
		};
	}
	const creditedBy =
		(db.prepare('SELECT id, number, total FROM invoice WHERE credit_for_id = ?').get(row.id) as
			Invoice['creditedBy'] | undefined) ?? null;

	const shared = {
		id: row.id,
		status: row.status,
		number: row.number,
		revision: row.revision,
		clientId: row.client_id,
		invoiceDate: row.invoice_date,
		deliveryDate: row.delivery_date,
		reference: row.reference,
		note: row.note,
		payments: readPayments(db, row.id),
		creditFor,
		creditedBy
	};

	if (row.status === 'issued') {
		return {
			...shared,
			dueDate: row.due_date!,
			lines: readLines(db, row.id),
			seller: JSON.parse(row.seller!) as Invoice['seller'],
			buyer: JSON.parse(row.buyer!) as ClientDetails,
			totals: storedTotals(db, row)
		};
	}

	// A draft follows your details and those of the client as they are now.
	const input = {
		clientId: row.client_id,
		invoiceDate: row.invoice_date,
		deliveryDate: row.delivery_date,
		lines: readLines(db, row.id)
	};
	return { ...shared, ...compose(db, input, creditFor) };
}

/** How an invoice stands towards being paid; see invoiceState. */
export function standingOf(invoice: Invoice): Standing {
	return {
		status: invoice.status,
		isCreditNote: invoice.creditFor !== null,
		paidAmount: invoice.payments.reduce((sum, payment) => sum + payment.amount, 0),
		total: invoice.totals.total,
		// Only an issued credit note lowers what is to be paid.
		creditedTotal: invoice.creditedBy?.number ? (invoice.creditedBy.total ?? 0) : 0,
		dueDate: invoice.dueDate
	};
}

export function getInvoice(db: Database.Database, id: number): Invoice | undefined {
	const row = db.prepare('SELECT * FROM invoice WHERE id = ?').get(id) as InvoiceRow | undefined;
	return row && toInvoice(db, row);
}

/**
 * An invoice is added up with the VAT rates of the year of its date, so that year has
 * to be known. The form says so in words; this is the last line of defence.
 */
function requireKnownYear(invoiceDate: IsoDate): void {
	const year = yearOf(invoiceDate);
	if (!hasRules(year)) throw new RangeError(`No tax rules for the year ${year}`);
}

type Supplied = Pick<DraftInput, 'deliveryDate' | 'lines'>;

/** The days that what is on an invoice was supplied on, whichever line says so. */
const suppliedDays = ({ lines, deliveryDate }: Supplied) =>
	[
		...new Set(
			lines.map(({ period }) => `${period?.from ?? deliveryDate} ${period?.to ?? deliveryDate}`)
		)
	]
		.sort()
		.join();

/**
 * Whether an invoice may not be saved or issued for falling under two VAT schemes. A
 * credit note follows its invoice. An issued invoice whose dates and periods stay as they
 * were is left alone: a change of scheme recorded later must not stop a correction.
 */
export function mixesSchemes(db: Database.Database, invoice: Supplied, current?: Invoice): boolean {
	if (current?.creditFor) return false;
	if (current?.status === 'issued' && suppliedDays(invoice) === suppliedDays(current)) return false;
	return mixedSchemes(vatSchemes(db), invoice.lines, invoice.deliveryDate);
}

/**
 * What stands in the way of issuing an invoice, or of saving a change to the issued one
 * that is given as `current`, with the VAT schemes the business has had.
 */
export function blockersOf(db: Database.Database, invoice: Invoice, current = invoice): Blocker[] {
	const blockers = issueBlockers(invoice);
	if (mixesSchemes(db, invoice, current)) blockers.push({ kind: 'mixed-schemes' });
	return blockers;
}

/** Saves a new draft and gives its id. */
export function createDraft(
	db: Database.Database,
	input: DraftInput,
	creditForId: number | null = null
): number {
	requireKnownYear(input.invoiceDate);
	const deliveryDate = deliveryDateOf(input.lines, input.deliveryDate);
	return db.transaction(() => {
		const now = nowText();
		const result = db
			.prepare(
				`INSERT INTO invoice (client_id, invoice_date, delivery_date, credit_for_id, reference,
					note, created_at, updated_at)
				 VALUES (@clientId, @invoiceDate, @deliveryDate, @creditForId, @reference, @note,
					@now, @now)`
			)
			.run({ ...input, deliveryDate, lines: undefined, creditForId, now });
		const id = Number(result.lastInsertRowid);
		writeLines(db, id, input.lines);
		return id;
	})();
}

export type DeleteResult =
	{ ok: true } | { ok: false; reason: 'not-found' | 'changed-meanwhile' | 'has-credit-note' };

/**
 * Removes an invoice for good, with its lines, payments and the PDFs that were kept of it. A draft
 * simply goes. An issued invoice goes as well, because the bookkeeping is yours: the
 * screen warns first. Its number comes free again when it was the last one of its year;
 * otherwise the numbers have a gap from then on.
 *
 * An invoice that has a credit note stays, because the credit note counts on what it
 * says: the credit note has to be removed first. With `revision`, only the invoice as it
 * was shown is removed.
 */
export function deleteInvoice(
	db: Database.Database,
	id: number,
	/** `seen` is the payments that were on the screen (see paymentsSeen). */
	options: { revision?: number; seen?: string } = {}
): DeleteResult {
	return db
		.transaction((): DeleteResult => {
			const invoice = getInvoice(db, id);
			if (!invoice) return { ok: false, reason: 'not-found' };
			if (isStale(invoice, options.revision)) return { ok: false, reason: 'changed-meanwhile' };
			// A payment recorded since would be removed without the screen having said so.
			if (options.seen !== undefined && options.seen !== paymentsSeen(invoice.payments)) {
				return { ok: false, reason: 'changed-meanwhile' };
			}
			if (invoice.creditedBy) return { ok: false, reason: 'has-credit-note' };
			if (invoice.status === 'issued') {
				// The database lets an issued invoice go only when this says it is meant.
				db.prepare('UPDATE invoice SET removing = 1 WHERE id = ?').run(id);
				db.prepare('DELETE FROM invoice_pdf WHERE invoice_id = ?').run(id);
			}
			db.prepare('DELETE FROM invoice WHERE id = ?').run(id);
			return { ok: true };
		})
		.immediate();
}

/**
 * How the invoice numbers of a year stand. An invoice gets its number when it is issued:
 * one more than the last number used in the year of its date. Under Settings the next
 * number can be moved further on, for example to count on from invoices that were made
 * in another program earlier that year.
 */
export type NumberSeries = {
	year: number;
	/** The last number that was used, or null when the year has no invoices yet. */
	lastUsed: string | null;
	/** The number after the year that the next invoice gets. */
	nextSequence: number;
	next: string;
};

export function numberSeries(db: Database.Database, year: number): NumberSeries {
	const used = db
		.prepare('SELECT number FROM invoice WHERE number_year = ? ORDER BY number_sequence')
		.pluck()
		.all(year) as string[];
	const asked = db
		.prepare('SELECT next_sequence FROM invoice_series WHERE year = ?')
		.pluck()
		.get(year) as number | undefined;
	const following = parseInvoiceNumber(nextInvoiceNumber(year, used))!.sequence;
	const nextSequence = Math.max(following, asked ?? 1);
	return {
		year,
		lastUsed: used.at(-1) ?? null,
		nextSequence,
		next: formatInvoiceNumber(year, nextSequence)
	};
}

/** The number the next invoice dated in a year gets. */
export const nextNumber = (db: Database.Database, year: number): string =>
	numberSeries(db, year).next;

/**
 * Whether the next number of a year can be set: that of this year, and that of last year as
 * long as it has no invoices. In January a last invoice is often still to be made for the old
 * year, and who comes from another program has numbers of that year already.
 */
export const canSetSequence = (db: Database.Database, year: number, today: IsoDate): boolean =>
	year === yearOf(today) ||
	(year === yearOf(today) - 1 && numberSeries(db, year).lastUsed === null);

/**
 * Sets the number the next invoice of a year gets. It can only move further on: a number
 * at or before the last one used would come out double. Gives false in that case.
 */
export function setNextSequence(db: Database.Database, year: number, sequence: number): boolean {
	return db
		.transaction(() => {
			const used = db
				.prepare('SELECT MAX(number_sequence) FROM invoice WHERE number_year = ?')
				.pluck()
				.get(year) as number | null;
			if (!Number.isSafeInteger(sequence) || sequence <= (used ?? 0)) return false;
			formatInvoiceNumber(year, sequence);
			db.prepare(
				`INSERT INTO invoice_series (year, next_sequence) VALUES (?, ?)
				 ON CONFLICT (year) DO UPDATE SET next_sequence = excluded.next_sequence`
			).run(year, sequence);
			return true;
		})
		.immediate();
}

/**
 * Whether a form or a button was made for another revision of the invoice than the one
 * that is stored: the invoice was changed in between, in another window or on another
 * device. Without a revision to compare with, nothing is held against it.
 */
const isStale = (invoice: Invoice, revision: number | undefined) =>
	revision !== undefined && revision !== invoice.revision;

/** Writes an invoice as issued: its number, the details of both parties and the amounts. */
function writeIssued(db: Database.Database, invoice: Invoice, number: string, now: string): void {
	const { id } = invoice;
	const { year, sequence } = parseInvoiceNumber(number)!;
	writeLines(db, id, invoice.lines);
	db.prepare('DELETE FROM invoice_vat WHERE invoice_id = ?').run(id);
	const insertVat = db.prepare(
		`INSERT INTO invoice_vat (invoice_id, kind, percent, rate, base, amount)
		 VALUES (?, ?, ?, ?, ?, ?)`
	);
	for (const group of invoice.totals.vat) {
		insertVat.run(id, group.kind, group.percent, group.rate, group.base, group.amount);
	}
	db.prepare(
		`UPDATE invoice SET status = 'issued', number = @number, number_year = @year,
			number_sequence = @sequence, client_id = @clientId, invoice_date = @invoiceDate,
			delivery_date = @deliveryDate, due_date = @dueDate, reference = @reference,
			note = @note, seller = @seller, buyer = @buyer, subtotal = @subtotal,
			vat_total = @vatTotal, total = @total, issued_at = COALESCE(issued_at, @now),
			revision = revision + 1, updated_at = @now
		 WHERE id = @id`
	).run({
		id,
		number,
		year,
		sequence,
		clientId: invoice.clientId,
		invoiceDate: invoice.invoiceDate,
		deliveryDate: invoice.deliveryDate,
		dueDate: invoice.dueDate,
		reference: invoice.reference,
		note: invoice.note,
		seller: JSON.stringify(invoice.seller),
		buyer: JSON.stringify(invoice.buyer),
		subtotal: invoice.totals.subtotal,
		vatTotal: invoice.totals.vatTotal,
		total: invoice.totals.total,
		now
	});
}

export type IssueResult =
	| { ok: true; number: string }
	| { ok: false; reason: 'not-a-draft' | 'changed-meanwhile' }
	| { ok: false; reason: 'blocked'; blockers: Blocker[] };

/**
 * Issues a draft: it gets the next number of the year of its date, your details and the
 * client's are copied onto it, and its amounts are stored. With `revision`, only the
 * draft as it was shown is issued, not one that was changed since.
 */
export function issueInvoice(
	db: Database.Database,
	id: number,
	options: { revision?: number; now?: Date } = {}
): IssueResult {
	return db
		.transaction((): IssueResult => {
			const invoice = getInvoice(db, id);
			if (!invoice || invoice.status !== 'draft') return { ok: false, reason: 'not-a-draft' };
			if (isStale(invoice, options.revision)) return { ok: false, reason: 'changed-meanwhile' };
			const blockers = blockersOf(db, invoice);
			if (blockers.length > 0) return { ok: false, reason: 'blocked', blockers };
			const number = nextNumber(db, yearOf(invoice.invoiceDate));
			writeIssued(db, invoice, number, (options.now ?? new Date()).toISOString());
			return { ok: true, number };
		})
		.immediate();
}

export type DateResult =
	{ ok: true } | { ok: false; reason: 'not-a-draft' | 'changed-meanwhile' | 'year-unknown' };

/**
 * Dates a draft that has been waiting on today. Only the invoice date moves: what was
 * delivered stays on its day, also when that was the day of the invoice until now.
 */
export function dateDraft(
	db: Database.Database,
	id: number,
	today: IsoDate,
	options: { revision?: number } = {}
): DateResult {
	return db
		.transaction((): DateResult => {
			const invoice = getInvoice(db, id);
			if (!invoice || invoice.status !== 'draft') return { ok: false, reason: 'not-a-draft' };
			if (isStale(invoice, options.revision)) return { ok: false, reason: 'changed-meanwhile' };
			if (!hasRules(yearOf(today))) return { ok: false, reason: 'year-unknown' };
			db.prepare(
				`UPDATE invoice SET invoice_date = ?, revision = revision + 1, updated_at = ?
				 WHERE id = ?`
			).run(today, nowText(), id);
			return { ok: true };
		})
		.immediate();
}

export type UpdateResult =
	| { ok: true }
	| { ok: false; reason: 'not-found' | 'changed-meanwhile' | 'has-credit-note' | 'other-year' }
	| { ok: false; reason: 'blocked'; blockers: Blocker[] };

/**
 * Changes an invoice. A credit note stays with the client of the invoice it corrects.
 *
 * A draft simply takes the new values. An issued invoice is put together again with your
 * details and the client's as they are now, and has to stay a complete invoice. It keeps
 * its number, so its date stays in the year of that number. An invoice that has a credit
 * note is left alone, because the credit note counts on what it says.
 *
 * With `revision`, the change is only made to the invoice as the form showed it: a form
 * that was still open while the invoice was changed or issued elsewhere is refused.
 */
export function updateInvoice(
	db: Database.Database,
	id: number,
	given: DraftInput,
	options: { revision?: number; now?: Date } = {}
): UpdateResult {
	const input = { ...given, deliveryDate: deliveryDateOf(given.lines, given.deliveryDate) };
	requireKnownYear(input.invoiceDate);
	return db
		.transaction((): UpdateResult => {
			const current = getInvoice(db, id);
			if (!current) return { ok: false, reason: 'not-found' };
			if (isStale(current, options.revision)) return { ok: false, reason: 'changed-meanwhile' };
			const clientId = current.creditFor ? current.clientId : input.clientId;
			const now = (options.now ?? new Date()).toISOString();

			if (current.status === 'draft') {
				db.prepare(
					`UPDATE invoice SET client_id = @clientId, invoice_date = @invoiceDate,
						delivery_date = @deliveryDate, reference = @reference, note = @note,
						revision = revision + 1, updated_at = @now
					 WHERE id = @id`
				).run({ ...input, lines: undefined, clientId, id, now });
				writeLines(db, id, input.lines);
				return { ok: true };
			}

			if (current.creditedBy) return { ok: false, reason: 'has-credit-note' };
			if (yearOf(input.invoiceDate) !== parseInvoiceNumber(current.number!)!.year) {
				return { ok: false, reason: 'other-year' };
			}
			const changed: Invoice = {
				...current,
				...input,
				clientId,
				...compose(db, { ...input, clientId }, current.creditFor, current.seller.vatScheme)
			};
			const blockers = blockersOf(db, changed, current);
			if (blockers.length > 0) return { ok: false, reason: 'blocked', blockers };
			writeIssued(db, changed, current.number!, now);
			return { ok: true };
		})
		.immediate();
}

export type CreditResult =
	| { ok: true; id: number }
	| { ok: false; reason: 'not-issued' | 'is-credit-note' | 'year-unknown' }
	| { ok: false; reason: 'exists'; id: number };

/**
 * Starts a credit note for an issued invoice: a draft with the same lines, each with its
 * number turned around, so the whole invoice is taken back. Lines can still be removed
 * or lowered before it is issued. An invoice gets at most one credit note.
 */
export function createCreditDraft(db: Database.Database, id: number, today: IsoDate): CreditResult {
	return db.transaction((): CreditResult => {
		const invoice = getInvoice(db, id);
		if (!invoice || invoice.status !== 'issued') return { ok: false, reason: 'not-issued' };
		if (invoice.creditFor) return { ok: false, reason: 'is-credit-note' };
		if (invoice.creditedBy) return { ok: false, reason: 'exists', id: invoice.creditedBy.id };
		if (!hasRules(yearOf(today))) return { ok: false, reason: 'year-unknown' };
		// Dated today, or on the day of the invoice when that lies ahead.
		const date = today < invoice.invoiceDate ? invoice.invoiceDate : today;
		const creditId = createDraft(
			db,
			{
				clientId: invoice.clientId,
				invoiceDate: date,
				// What is taken back was supplied on the day the invoice says.
				deliveryDate: invoice.deliveryDate,
				reference: invoice.reference,
				note: '',
				lines: invoice.lines.map((line) => ({ ...line, quantity: -line.quantity || 0 }))
			},
			id
		);
		return { ok: true, id: creditId };
	})();
}

/** What became of the periods of the lines: all moved on, none, or only some of them. */
export type CopiedPeriods = 'moved' | 'dropped' | 'partly';

export type CopyResult =
	/** `periods` is null when the invoice had none. */
	| { ok: true; id: number; periods: CopiedPeriods | null }
	| { ok: false; reason: 'not-found' | 'is-credit-note' | 'year-unknown' };

/**
 * Starts a new draft with the client and the lines of an invoice. It is a new invoice:
 * dated today, with the VAT rates of this year, and with lines that fit the VAT scheme of
 * the business on the day of supply. A line for a whole month, quarter or year gets the one
 * that follows, as for a subscription. The reference, the note and any other period belonged
 * to the old one and stay behind. A credit note is not copied.
 */
export function copyInvoice(db: Database.Database, id: number, today: IsoDate): CopyResult {
	return db.transaction((): CopyResult => {
		const invoice = getInvoice(db, id);
		if (!invoice) return { ok: false, reason: 'not-found' };
		if (invoice.creditFor) return { ok: false, reason: 'is-credit-note' };
		if (!hasRules(yearOf(today))) return { ok: false, reason: 'year-unknown' };
		const periods = invoice.lines.flatMap(({ period }) => (period ? [period] : []));
		const moved = periods.filter(followingPeriod).length;
		const lines = invoice.lines.map(({ period, ...line }): LineItem => {
			const next = period && followingPeriod(period);
			return next ? { ...line, period: next } : line;
		});
		const vatScheme = vatSchemeOn(db, deliveryDateOf(lines, today));
		const copyId = createDraft(db, {
			clientId: invoice.clientId,
			invoiceDate: today,
			deliveryDate: today,
			reference: '',
			note: '',
			lines: lines.map((line) => ({ ...line, vat: fitVat(line.vat, vatScheme) }))
		});
		return {
			ok: true,
			id: copyId,
			periods:
				periods.length === 0
					? null
					: moved === 0
						? 'dropped'
						: moved === periods.length
							? 'moved'
							: 'partly'
		};
	})();
}

/** The PDF that was kept for a revision of an issued invoice, when there is one. */
export function storedPdf(db: Database.Database, id: number, revision: number): Buffer | undefined {
	return db
		.prepare('SELECT pdf FROM invoice_pdf WHERE invoice_id = ? AND revision = ?')
		.pluck()
		.get(id, revision) as Buffer | undefined;
}

/**
 * Keeps the PDF of an issued invoice as it is now. The first one that is kept for a
 * revision stays. A PDF that was drawn for another revision than the invoice has by now
 * is not kept, and neither is one of a draft.
 */
export function storePdf(db: Database.Database, id: number, revision: number, pdf: Buffer): void {
	db.prepare(
		`INSERT OR IGNORE INTO invoice_pdf (invoice_id, revision, pdf, created_at)
		 SELECT id, revision, @pdf, @now FROM invoice
		 WHERE id = @id AND revision = @revision AND status = 'issued'`
	).run({ id, revision, pdf, now: nowText() });
}

/**
 * The PDFs that were kept of an issued invoice before it was changed, the latest first.
 * These are the invoice as it may have been sent.
 */
export function earlierPdfs(
	db: Database.Database,
	id: number
): { revision: number; createdAt: string }[] {
	return db
		.prepare(
			`SELECT p.revision, p.created_at AS createdAt
			 FROM invoice_pdf p JOIN invoice i ON i.id = p.invoice_id
			 WHERE p.invoice_id = ? AND p.revision < i.revision
			 ORDER BY p.revision DESC`
		)
		.all(id) as { revision: number; createdAt: string }[];
}

type SummaryRow = {
	id: number;
	status: 'draft' | 'issued';
	number: string | null;
	client_id: number;
	client_name: string;
	invoice_date: IsoDate;
	due_date: IsoDate | null;
	subtotal: Cents | null;
	total: Cents | null;
	paid_amount: Cents;
	credit_for_id: number | null;
	credited_total: Cents | null;
};

/** Invoices for a list: drafts first, then the newest invoice first. */
export function listInvoices(
	db: Database.Database,
	filter: { clientId?: number } = {}
): InvoiceSummary[] {
	const rows = db
		.prepare(
			`SELECT i.id, i.status, i.number, i.client_id, i.invoice_date, i.due_date, i.subtotal, i.total,
				i.credit_for_id,
				(SELECT COALESCE(SUM(amount), 0) FROM payment WHERE invoice_id = i.id) AS paid_amount,
				COALESCE(json_extract(i.buyer, '$.name'), c.name) AS client_name,
				(SELECT note.total FROM invoice note
				 WHERE note.credit_for_id = i.id AND note.status = 'issued') AS credited_total
			 FROM invoice i JOIN client c ON c.id = i.client_id
			 WHERE @clientId IS NULL OR i.client_id = @clientId
			 ORDER BY i.status = 'draft' DESC, i.invoice_date DESC, i.number_sequence DESC, i.id DESC`
		)
		.all({ clientId: filter.clientId ?? null }) as SummaryRow[];
	return rows.map((row) => {
		// The amounts of a draft are not stored: they follow its lines.
		const draft = row.status === 'draft' ? getInvoice(db, row.id)! : undefined;
		return {
			id: row.id,
			status: row.status,
			number: row.number,
			clientId: row.client_id,
			clientName: row.client_name,
			invoiceDate: row.invoice_date,
			dueDate: draft ? draft.dueDate : row.due_date!,
			subtotal: draft ? draft.totals.subtotal : row.subtotal!,
			total: draft ? draft.totals.total : row.total!,
			paidAmount: row.paid_amount,
			isCreditNote: row.credit_for_id !== null,
			creditedTotal: row.credited_total ?? 0
		};
	});
}

/**
 * Everything charged on issued invoices dated in a calendar year, without VAT and with
 * credit notes taken off. This is the turnover the small-business scheme (KOR) looks at.
 */
export function turnoverOfYear(db: Database.Database, year: number): Cents {
	return db
		.prepare(
			`SELECT COALESCE(SUM(subtotal), 0) FROM invoice
			 WHERE status = 'issued' AND invoice_date BETWEEN ? AND ?`
		)
		.pluck()
		.get(`${year}-01-01`, `${year}-12-31`) as Cents;
}

/**
 * Whether the turnover of a year was over an amount at any moment. A credit note can bring
 * it back under the limit of the small-business scheme, but not bring the scheme back.
 */
export function turnoverPassed(db: Database.Database, year: number, limit: Cents): boolean {
	const subtotals = db
		.prepare(
			`SELECT subtotal FROM invoice WHERE status = 'issued' AND invoice_date BETWEEN ? AND ?
			 ORDER BY invoice_date, number_sequence`
		)
		.pluck()
		.all(`${year}-01-01`, `${year}-12-31`) as Cents[];
	let sum = 0;
	return subtotals.some((subtotal) => (sum += subtotal) > limit);
}
