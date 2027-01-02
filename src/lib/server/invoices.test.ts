import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClientDetails } from '../client.ts';
import type { Company } from '../company.ts';
import { nl } from '../i18n/nl.ts';
import {
	invoiceState,
	openAmount,
	outstandingOf,
	owedBack,
	readInvoiceForm,
	type Blocker,
	type DraftInput,
	type Invoice,
	type LineItem
} from '../invoice.ts';
import * as taxRules from '../tax/rules/index.ts';
import { createClient, updateClient } from './clients.ts';
import { saveCompany } from './company.ts';
import { openDatabase } from './db.ts';
import {
	canSetSequence,
	copyInvoice,
	createCreditDraft,
	createDraft,
	dateDraft,
	deleteInvoice,
	earlierPdfs,
	getInvoice,
	issueInvoice,
	listInvoices,
	nextNumber,
	numberSeries,
	setNextSequence,
	standingOf,
	storedPdf,
	storePdf,
	turnoverOfYear,
	updateInvoice
} from './invoices.ts';
import { addPayment, removePayment } from './payments.ts';

const company: Company = {
	name: 'Voorbeeld Advies',
	address: 'Dorpsstraat 12',
	postcode: '1234 AB',
	city: 'Voorbeeldstad',
	kvk: '12345678',
	vatScheme: 'standard',
	vatPeriod: 'quarter',
	vatId: 'NL001234567B01',
	iban: 'NL91ABNA0417164300',
	accountHolder: 'V. Voorbeeld',
	email: 'info@voorbeeld.nl',
	phone: '06 12345678',
	paymentTermDays: 14
};

const client: ClientDetails = {
	name: 'Bakkerij Jansen',
	contact: 'Jan',
	address: 'Molenweg 3',
	postcode: '5678 CD',
	city: 'Broodstad',
	email: '',
	kvk: '',
	vatId: '',
	paymentTermDays: null
};

// 7,5 × € 85,00 = € 637,50 and 2 × € 19,99 = € 39,98
const hours: LineItem = { description: 'Advies', quantity: 750, unitPrice: 8500, vat: 'high' };
const books: LineItem = { description: 'Boeken', quantity: 200, unitPrice: 1999, vat: 'low' };

// 21% of € 637,50 = € 133,875 → € 133,88; 9% of € 39,98 = € 3,5982 → € 3,60
// € 677,48 + € 137,48 = € 814,96
const totals = {
	subtotal: 67_748,
	vat: [
		{ kind: 'high', percent: 21, rate: 21, base: 63_750, amount: 13_388 },
		{ kind: 'low', percent: 9, rate: 9, base: 3998, amount: 360 }
	],
	vatTotal: 13_748,
	total: 81_496
};

/** Records a payment of all that is open on an invoice. */
function payInFull(db: ReturnType<typeof openDatabase>, id: number, paidOn: string) {
	const amount = openAmount(standingOf(getInvoice(db, id)!));
	return addPayment(db, id, { paidOn, amount });
}

/** Removes every payment of an invoice. */
function undoPayments(db: ReturnType<typeof openDatabase>, id: number) {
	for (const payment of getInvoice(db, id)!.payments) removePayment(db, id, payment.id);
}

function setup() {
	const db = openDatabase(':memory:');
	saveCompany(db, company);
	const clientId = createClient(db, client);
	const input = (changes: Partial<DraftInput> = {}): DraftInput => ({
		clientId,
		invoiceDate: '2026-03-01',
		deliveryDate: '2026-02-28',
		reference: 'PO-12',
		note: 'Bedankt',
		lines: [hours, books],
		...changes
	});
	const draft = (changes: Partial<DraftInput> = {}) => createDraft(db, input(changes));
	const issue = (id: number) => {
		const result = issueInvoice(db, id);
		if (!result.ok) throw new Error(`Not issued: ${JSON.stringify(result)}`);
		return id;
	};
	/** Makes a draft and issues it; gives its id. */
	const issued = (changes: Partial<DraftInput> = {}) => issue(draft(changes));
	/** Starts the credit note for an invoice; gives the id of that draft. */
	const credit = (id: number, today = '2026-03-05') => {
		const result = createCreditDraft(db, id, today);
		if (!result.ok) throw new Error(`No credit note: ${JSON.stringify(result)}`);
		return result.id;
	};
	/** Starts the credit note for an invoice and issues it; gives its id. */
	const issuedCredit = (id: number, today?: string) => issue(credit(id, today));
	const get = (id: number) => getInvoice(db, id)!;
	const summary = (id: number) => listInvoices(db).find((row) => row.id === id)!;
	/** The invoice as the database holds it, column by column. */
	const row = (id: number) =>
		db.prepare('SELECT * FROM invoice WHERE id = ?').get(id) as Record<string, unknown>;
	/** Keeps a PDF for the invoice as it is now; gives the revision it was kept for. */
	const keepPdf = (id: number, text = 'kept') => {
		const { revision } = get(id);
		storePdf(db, id, revision, Buffer.from(text));
		return revision;
	};
	/** The text of the PDF that was kept for a revision of an invoice. */
	const pdf = (id: number, revision: number) => storedPdf(db, id, revision)?.toString();
	return {
		db,
		clientId,
		input,
		draft,
		issued,
		credit,
		issuedCredit,
		get,
		summary,
		row,
		keepPdf,
		pdf
	};
}

type Context = ReturnType<typeof setup>;

/** Everything stored about one invoice, to see that something refused changed nothing. */
function stored(db: Context['db'], id: number) {
	return {
		invoice: db.prepare('SELECT * FROM invoice WHERE id = ?').all(id),
		lines: db.prepare('SELECT * FROM invoice_line WHERE invoice_id = ? ORDER BY id').all(id),
		vat: db.prepare('SELECT * FROM invoice_vat WHERE invoice_id = ? ORDER BY kind').all(id),
		payments: db.prepare('SELECT * FROM payment WHERE invoice_id = ? ORDER BY id').all(id),
		pdf: db.prepare('SELECT * FROM invoice_pdf WHERE invoice_id = ? ORDER BY revision').all(id)
	};
}

describe('drafts', () => {
	it('come back as they were saved, without a number', () => {
		const { draft, input, get, row } = setup();
		const id = draft();
		const invoice = get(id);
		expect(invoice).toMatchObject(input());
		expect(invoice).toMatchObject({
			status: 'draft',
			number: null,
			revision: 1,
			payments: [],
			creditFor: null,
			creditedBy: null
		});
		expect(invoice.totals).toEqual(totals);
		// Nothing of what issuing or paying writes is there yet.
		expect(row(id)).toMatchObject({
			status: 'draft',
			number: null,
			number_year: null,
			number_sequence: null,
			revision: 1,
			due_date: null,
			seller: null,
			buyer: null,
			subtotal: null,
			vat_total: null,
			total: null,
			issued_at: null
		});
	});

	it('follow the client and the business details as they are now', () => {
		const { db, clientId, draft, get } = setup();
		const id = draft();
		updateClient(db, clientId, { ...client, name: 'Bakkerij De Vries' });
		saveCompany(db, { ...company, city: 'Elders' });
		expect(get(id).buyer.name).toBe('Bakkerij De Vries');
		expect(get(id).seller.city).toBe('Elders');
	});

	it('are due after the term of the client, else that of the business', () => {
		const { db, clientId, draft, get } = setup();
		const id = draft();
		// 1 March + 14 days
		expect(get(id).dueDate).toBe('2026-03-15');
		updateClient(db, clientId, { ...client, paymentTermDays: 30 });
		// 1 March + 30 days
		expect(get(id).dueDate).toBe('2026-03-31');
		updateClient(db, clientId, { ...client, paymentTermDays: 0 });
		expect(get(id).dueDate).toBe('2026-03-01');
	});

	it('can be changed and deleted', () => {
		const { db, draft, input, get } = setup();
		const id = draft();
		const changed = input({ reference: 'PO-13', lines: [books] });
		expect(updateInvoice(db, id, changed)).toEqual({ ok: true });
		expect(get(id)).toMatchObject({ ...changed, status: 'draft', number: null });
		expect(deleteInvoice(db, id).ok).toBe(true);
		expect(getInvoice(db, id)).toBeUndefined();
		expect(db.prepare('SELECT count(*) FROM invoice_line').pluck().get()).toBe(0);
		expect(deleteInvoice(db, id).ok).toBe(false);
		expect(updateInvoice(db, id, changed)).toEqual({ ok: false, reason: 'not-found' });
	});

	it('take any change, also one that could not be issued', () => {
		const { db, clientId, draft, input, get } = setup();
		const id = draft();
		const other = createClient(db, { ...client, name: 'Slagerij Bakker', address: '' });
		const changed = input({
			clientId: other,
			invoiceDate: '2027-02-01',
			deliveryDate: '2027-01-31',
			reference: '',
			note: '',
			lines: []
		});
		expect(updateInvoice(db, id, changed)).toEqual({ ok: true });
		expect(get(id)).toMatchObject({ ...changed, status: 'draft', number: null });
		expect(get(id).buyer.name).toBe('Slagerij Bakker');
		expect(get(id).totals).toEqual({ subtotal: 0, vat: [], vatTotal: 0, total: 0 });
		expect(listInvoices(db, { clientId })).toEqual([]);
	});

	it('are refused in a year without tax rules, new or changed', () => {
		const { db, draft, input, get } = setup();
		expect(() => draft({ invoiceDate: '2025-12-31' })).toThrow(RangeError);
		expect(() => draft({ invoiceDate: '2028-01-01' })).toThrow(RangeError);
		expect(db.prepare('SELECT count(*) FROM invoice').pluck().get()).toBe(0);
		const id = draft();
		expect(() => updateInvoice(db, id, input({ invoiceDate: '2028-01-01', lines: [] }))).toThrow(
			RangeError
		);
		expect(get(id)).toMatchObject(input());
	});
});

describe('numbering', () => {
	it('counts within the year of the invoice date, each year on its own', () => {
		const { issued, get } = setup();
		expect(get(issued({ invoiceDate: '2027-01-05' })).number).toBe('2027-0001');
		expect(get(issued({ invoiceDate: '2027-01-06' })).number).toBe('2027-0002');
		expect(get(issued({ invoiceDate: '2026-12-31' })).number).toBe('2026-0001');
		expect(get(issued({ invoiceDate: '2027-02-01' })).number).toBe('2027-0003');
	});

	it('gives the number as the result of issuing', () => {
		const { db, draft, get } = setup();
		const id = draft();
		expect(issueInvoice(db, id)).toEqual({ ok: true, number: '2026-0001' });
		expect(get(id)).toMatchObject({ status: 'issued', number: '2026-0001' });
	});

	it('says what the next number will be', () => {
		const { db, issued } = setup();
		expect(nextNumber(db, 2027)).toBe('2027-0001');
		expect(numberSeries(db, 2027)).toEqual({
			year: 2027,
			lastUsed: null,
			nextSequence: 1,
			next: '2027-0001'
		});
		issued({ invoiceDate: '2027-01-05' });
		expect(nextNumber(db, 2027)).toBe('2027-0002');
		expect(numberSeries(db, 2027)).toEqual({
			year: 2027,
			lastUsed: '2027-0001',
			nextSequence: 2,
			next: '2027-0002'
		});
		expect(nextNumber(db, 2026)).toBe('2026-0001');
	});

	it('gives no number to a draft, so deleting one leaves no gap', () => {
		const { db, draft, issued, get } = setup();
		const thrownAway = draft();
		expect(nextNumber(db, 2026)).toBe('2026-0001');
		deleteInvoice(db, thrownAway);
		expect(get(issued()).number).toBe('2026-0001');
	});

	it('follows the order of issuing, not that of making the drafts or of their dates', () => {
		const { db, draft } = setup();
		const first = draft({ invoiceDate: '2026-03-01' });
		const second = draft({ invoiceDate: '2026-05-01' });
		expect(issueInvoice(db, second)).toEqual({ ok: true, number: '2026-0001' });
		expect(issueInvoice(db, first)).toEqual({ ok: true, number: '2026-0002' });
	});

	it('takes the year from the date the draft has when it is issued', () => {
		const { db, draft, input } = setup();
		const id = draft({ invoiceDate: '2026-12-31' });
		updateInvoice(db, id, input({ invoiceDate: '2027-01-02' }));
		expect(issueInvoice(db, id)).toEqual({ ok: true, number: '2027-0001' });
		expect(nextNumber(db, 2026)).toBe('2026-0001');
	});

	it('records the moment of issuing', () => {
		const { db, draft, row } = setup();
		const id = draft();
		expect(row(id).issued_at).toBeNull();
		issueInvoice(db, id, { now: new Date('2026-03-01T10:11:12.000Z') });
		expect(row(id)).toMatchObject({
			issued_at: '2026-03-01T10:11:12.000Z',
			updated_at: '2026-03-01T10:11:12.000Z'
		});
	});
});

describe('the next number set under Settings', () => {
	it('starts a year at another number, and the year counts on from there', () => {
		const { db, draft } = setup();
		expect(setNextSequence(db, 2026, 38)).toBe(true);
		expect(numberSeries(db, 2026)).toEqual({
			year: 2026,
			lastUsed: null,
			nextSequence: 38,
			next: '2026-0038'
		});
		expect(issueInvoice(db, draft())).toEqual({ ok: true, number: '2026-0038' });
		expect(numberSeries(db, 2026)).toEqual({
			year: 2026,
			lastUsed: '2026-0038',
			nextSequence: 39,
			next: '2026-0039'
		});
		expect(issueInvoice(db, draft())).toEqual({ ok: true, number: '2026-0039' });
		expect(issueInvoice(db, draft())).toEqual({ ok: true, number: '2026-0040' });
	});

	it('can skip ahead in a year that has invoices already', () => {
		const { db, draft, issued } = setup();
		issued();
		issued();
		expect(setNextSequence(db, 2026, 10)).toBe(true);
		expect(numberSeries(db, 2026)).toEqual({
			year: 2026,
			lastUsed: '2026-0002',
			nextSequence: 10,
			next: '2026-0010'
		});
		expect(issueInvoice(db, draft())).toEqual({ ok: true, number: '2026-0010' });
		expect(nextNumber(db, 2026)).toBe('2026-0011');
	});

	it.each([3, 2, 1, 0, -1, 4.5, Number.NaN, Number.POSITIVE_INFINITY])(
		'refuses %s when 2026-0003 was the last number used',
		(sequence) => {
			const { db, draft, issued } = setup();
			issued();
			issued();
			issued();
			expect(setNextSequence(db, 2026, sequence)).toBe(false);
			expect(db.prepare('SELECT count(*) FROM invoice_series').pluck().get()).toBe(0);
			expect(issueInvoice(db, draft())).toEqual({ ok: true, number: '2026-0004' });
		}
	);

	it('accepts the number right after the last one used', () => {
		const { db, draft, issued } = setup();
		issued();
		expect(setNextSequence(db, 2026, 2)).toBe(true);
		expect(issueInvoice(db, draft())).toEqual({ ok: true, number: '2026-0002' });
	});

	it('refuses zero and below for a year without invoices', () => {
		const { db } = setup();
		expect(setNextSequence(db, 2026, 0)).toBe(false);
		expect(setNextSequence(db, 2026, -38)).toBe(false);
		expect(nextNumber(db, 2026)).toBe('2026-0001');
	});

	it('keeps a number that was set when a later one is refused', () => {
		const { db, issued } = setup();
		issued();
		issued();
		expect(setNextSequence(db, 2026, 10)).toBe(true);
		expect(setNextSequence(db, 2026, 2)).toBe(false);
		expect(nextNumber(db, 2026)).toBe('2026-0010');
	});

	it('can be moved back, as long as it stays past the last number used', () => {
		const { db, draft, issued } = setup();
		issued();
		issued();
		expect(setNextSequence(db, 2026, 38)).toBe(true);
		expect(setNextSequence(db, 2026, 10)).toBe(true);
		expect(nextNumber(db, 2026)).toBe('2026-0010');
		// Back to where the year would have been by itself.
		expect(setNextSequence(db, 2026, 3)).toBe(true);
		expect(issueInvoice(db, draft())).toEqual({ ok: true, number: '2026-0003' });
	});

	it('can be moved back to 1 in a year without invoices', () => {
		const { db, draft } = setup();
		expect(setNextSequence(db, 2026, 38)).toBe(true);
		expect(setNextSequence(db, 2026, 1)).toBe(true);
		expect(issueInvoice(db, draft())).toEqual({ ok: true, number: '2026-0001' });
	});

	it('cannot be set again to a number once that number was used', () => {
		const { db, draft } = setup();
		expect(setNextSequence(db, 2026, 38)).toBe(true);
		expect(issueInvoice(db, draft())).toEqual({ ok: true, number: '2026-0038' });
		expect(setNextSequence(db, 2026, 38)).toBe(false);
		expect(setNextSequence(db, 2026, 37)).toBe(false);
		expect(nextNumber(db, 2026)).toBe('2026-0039');
	});

	it('can be set for this year, and for last year until that has an invoice', () => {
		const { db, issued } = setup();
		const allowed = () =>
			[2025, 2026, 2027, 2028].filter((year) => canSetSequence(db, year, '2027-01-02'));
		expect(allowed()).toEqual([2026, 2027]);
		issued({ invoiceDate: '2027-01-01' });
		expect(allowed()).toEqual([2026, 2027]);
		// A number that was set does not count: no invoice has it yet.
		setNextSequence(db, 2026, 38);
		expect(allowed()).toEqual([2026, 2027]);
		issued({ invoiceDate: '2026-12-31' });
		expect(allowed()).toEqual([2027]);
	});

	it('is kept per year', () => {
		const { db, draft } = setup();
		expect(setNextSequence(db, 2027, 38)).toBe(true);
		expect(nextNumber(db, 2026)).toBe('2026-0001');
		expect(issueInvoice(db, draft({ invoiceDate: '2026-12-31' }))).toEqual({
			ok: true,
			number: '2026-0001'
		});
		expect(issueInvoice(db, draft({ invoiceDate: '2027-01-01' }))).toEqual({
			ok: true,
			number: '2027-0038'
		});
		// Numbers used in 2027 do not stand in the way of a lower number in 2026.
		expect(setNextSequence(db, 2026, 5)).toBe(true);
		expect(setNextSequence(db, 2027, 38)).toBe(false);
		expect(nextNumber(db, 2026)).toBe('2026-0005');
		expect(nextNumber(db, 2027)).toBe('2027-0039');
	});

	it('goes for credit notes as well: they share the series with the invoices', () => {
		const { db, draft, issued, credit } = setup();
		expect(setNextSequence(db, 2026, 38)).toBe(true);
		const id = issued();
		const noteId = credit(id);
		expect(issueInvoice(db, noteId)).toEqual({ ok: true, number: '2026-0039' });
		expect(issueInvoice(db, draft())).toEqual({ ok: true, number: '2026-0040' });
		expect(setNextSequence(db, 2026, 39)).toBe(false);
	});

	it('is not used up by an invoice that could not be issued', () => {
		const { db, draft } = setup();
		expect(setNextSequence(db, 2026, 38)).toBe(true);
		expect(issueInvoice(db, draft({ lines: [] })).ok).toBe(false);
		expect(issueInvoice(db, draft())).toEqual({ ok: true, number: '2026-0038' });
	});

	it('counts on past 9999', () => {
		const { db, draft, issued } = setup();
		expect(setNextSequence(db, 2026, 9999)).toBe(true);
		expect(issueInvoice(db, draft())).toEqual({ ok: true, number: '2026-9999' });
		expect(issueInvoice(db, draft())).toEqual({ ok: true, number: '2026-10000' });
		// "2026-10000" comes before "2026-9999" as text, but it is the last one used.
		expect(numberSeries(db, 2026)).toEqual({
			year: 2026,
			lastUsed: '2026-10000',
			nextSequence: 10_001,
			next: '2026-10001'
		});
		const last = issued();
		expect(listInvoices(db)[0]).toMatchObject({ id: last, number: '2026-10001' });
	});

	it('throws on a number that could never be written, and stores nothing', () => {
		const { db } = setup();
		expect(() => setNextSequence(db, 2026, 1_000_000_000)).toThrow(RangeError);
		expect(() => setNextSequence(db, 26, 38)).toThrow(RangeError);
		expect(db.prepare('SELECT count(*) FROM invoice_series').pluck().get()).toBe(0);
		expect(setNextSequence(db, 2026, 999_999_999)).toBe(true);
		expect(nextNumber(db, 2026)).toBe('2026-999999999');
	});
});

describe('refusing to issue', () => {
	const refused: [string, Partial<Company>, Partial<ClientDetails>, LineItem[], Blocker][] = [
		[
			'incomplete business details',
			{ iban: '' },
			{},
			[hours],
			{ kind: 'company', missing: ['iban'] }
		],
		[
			'a client without an address',
			{},
			{ address: '' },
			[hours],
			{ kind: 'client', missing: ['address'] }
		],
		[
			'reversed VAT without the VAT id of the client',
			{},
			{},
			[{ ...hours, vat: 'reverse-high' }],
			{ kind: 'client-vat-id' }
		],
		['no lines', {}, {}, [], { kind: 'no-lines' }],
		['a total below zero', {}, {}, [{ ...hours, quantity: -100 }], { kind: 'negative-total' }]
	];

	it.each(refused)(
		'%s: nothing changes',
		(_name, companyChanges, clientChanges, lines, blocker) => {
			const { db, clientId, draft, get } = setup();
			saveCompany(db, { ...company, ...companyChanges });
			updateClient(db, clientId, { ...client, ...clientChanges });
			const id = draft({ lines });
			const before = stored(db, id);
			expect(issueInvoice(db, id)).toEqual({ ok: false, reason: 'blocked', blockers: [blocker] });
			expect(stored(db, id)).toEqual(before);
			expect(get(id)).toMatchObject({ status: 'draft', number: null, lines });
			expect(db.prepare('SELECT count(*) FROM invoice_vat').pluck().get()).toBe(0);
			expect(nextNumber(db, 2026)).toBe('2026-0001');
		}
	);

	it('names every reason at once', () => {
		const { db, clientId, draft } = setup();
		saveCompany(db, { ...company, kvk: '' });
		updateClient(db, clientId, { ...client, city: '' });
		expect(issueInvoice(db, draft({ lines: [] }))).toEqual({
			ok: false,
			reason: 'blocked',
			blockers: [
				{ kind: 'company', missing: ['kvk'] },
				{ kind: 'client', missing: ['city'] },
				{ kind: 'no-lines' }
			]
		});
	});

	it('an unknown invoice, or one that was issued already', () => {
		const { db, issued, get, row } = setup();
		expect(issueInvoice(db, 999)).toEqual({ ok: false, reason: 'not-a-draft' });
		const id = issued();
		const before = stored(db, id);
		expect(issueInvoice(db, id, { now: new Date('2030-01-01T00:00:00Z') })).toEqual({
			ok: false,
			reason: 'not-a-draft'
		});
		expect(stored(db, id)).toEqual(before);
		expect(get(id).number).toBe('2026-0001');
		expect(row(id).issued_at).not.toBe('2030-01-01T00:00:00.000Z');
		expect(nextNumber(db, 2026)).toBe('2026-0002');
	});
});

describe('the copy on an issued invoice', () => {
	it('is taken when the invoice is issued, not when the draft was made', () => {
		const { db, clientId, draft, get } = setup();
		const id = draft();
		const moved: Company = { ...company, city: 'Elders', paymentTermDays: 30 };
		const renamed: ClientDetails = { ...client, name: 'Bakkerij De Vries' };
		saveCompany(db, moved);
		updateClient(db, clientId, renamed);
		expect(issueInvoice(db, id).ok).toBe(true);
		// 1 March + 30 days
		expect(get(id)).toMatchObject({ seller: moved, buyer: renamed, dueDate: '2026-03-31' });
	});

	it('does not follow later changes to the business or the client', () => {
		const { db, clientId, issued, get, summary } = setup();
		const id = issued();
		saveCompany(db, {
			...company,
			name: 'Nieuwe Naam',
			city: 'Elders',
			vatScheme: 'kor',
			paymentTermDays: 60
		});
		updateClient(db, clientId, {
			...client,
			name: 'Bakkerij De Vries',
			address: 'Nieuweweg 1',
			paymentTermDays: 90
		});
		const invoice = get(id);
		expect(invoice.seller).toEqual(company);
		expect(invoice.buyer).toEqual(client);
		expect(invoice.dueDate).toBe('2026-03-15');
		expect(invoice.lines).toEqual([hours, books]);
		expect(invoice.totals).toEqual(totals);
		expect(summary(id)).toMatchObject({ dueDate: '2026-03-15', total: 81_496 });
	});

	it('stores the hand-worked amounts', () => {
		const { db, issued } = setup();
		const id = issued();
		expect(
			db.prepare('SELECT subtotal, vat_total, total FROM invoice WHERE id = ?').get(id)
		).toEqual({ subtotal: 67_748, vat_total: 13_748, total: 81_496 });
		expect(
			db
				.prepare(
					'SELECT kind, percent, rate, base, amount FROM invoice_vat WHERE invoice_id = ? ORDER BY kind'
				)
				.all(id)
		).toEqual(totals.vat);
	});
});

describe('the revision of an invoice', () => {
	it('starts at 1 and goes up by one with every change of what the invoice says', () => {
		const { db, draft, input, get, row } = setup();
		const id = draft();
		expect(get(id).revision).toBe(1);
		updateInvoice(db, id, input({ reference: 'PO-13' }));
		expect(get(id).revision).toBe(2);
		// Saving the same values once more counts as well.
		updateInvoice(db, id, input({ reference: 'PO-13' }));
		expect(get(id).revision).toBe(3);
		issueInvoice(db, id);
		expect(get(id).revision).toBe(4);
		updateInvoice(db, id, input({ reference: 'PO-14' }));
		expect(get(id).revision).toBe(5);
		expect(row(id).revision).toBe(5);
	});

	it('stays where it is when the invoice is paid, drawn or credited', () => {
		const { db, issued, credit, keepPdf, get } = setup();
		const id = issued();
		expect(get(id).revision).toBe(2);
		keepPdf(id);
		payInFull(db, id, '2026-03-10');
		undoPayments(db, id);
		const noteId = credit(id);
		// The credit note is an invoice of its own, with its own count.
		expect(get(noteId).revision).toBe(1);
		issueInvoice(db, noteId);
		expect(get(noteId).revision).toBe(2);
		expect(get(id).revision).toBe(2);
	});

	it('stays where it is when issuing or a change is refused', () => {
		const { db, draft, issued, input, get } = setup();
		const waiting = draft({ lines: [] });
		expect(issueInvoice(db, waiting).ok).toBe(false);
		expect(get(waiting).revision).toBe(1);
		const id = issued();
		expect(updateInvoice(db, id, input({ lines: [] })).ok).toBe(false);
		expect(updateInvoice(db, id, input({ invoiceDate: '2027-01-01' })).ok).toBe(false);
		expect(issueInvoice(db, id).ok).toBe(false);
		expect(get(id).revision).toBe(2);
	});
});

describe('an invoice that was changed elsewhere meanwhile', () => {
	const refused = { ok: false, reason: 'changed-meanwhile' };

	it('takes a change that names the revision it has', () => {
		const { db, draft, input, get } = setup();
		const id = draft();
		expect(updateInvoice(db, id, input({ reference: 'A' }), { revision: 1 })).toEqual({ ok: true });
		expect(updateInvoice(db, id, input({ reference: 'B' }), { revision: 2 })).toEqual({ ok: true });
		expect(issueInvoice(db, id, { revision: 3 })).toEqual({ ok: true, number: '2026-0001' });
		expect(updateInvoice(db, id, input({ reference: 'C' }), { revision: 4 })).toEqual({ ok: true });
		expect(get(id)).toMatchObject({ reference: 'C', revision: 5 });
	});

	it.each([1, 3, 0, -1, 99])(
		'refuses a change to a draft at revision 2 that names revision %s',
		(revision) => {
			const { db, draft, input } = setup();
			const id = draft();
			updateInvoice(db, id, input({ reference: 'PO-13' }));
			const before = stored(db, id);
			expect(updateInvoice(db, id, input({ lines: [books] }), { revision })).toEqual(refused);
			expect(stored(db, id)).toEqual(before);
		}
	);

	it('refuses a change to an issued invoice that names an earlier revision', () => {
		const { db, issued, input, keepPdf, get } = setup();
		const id = issued();
		updateInvoice(db, id, input({ reference: 'PO-13' }));
		keepPdf(id);
		expect(get(id).revision).toBe(3);
		const before = stored(db, id);
		expect(updateInvoice(db, id, input({ lines: [books] }), { revision: 2 })).toEqual(refused);
		expect(stored(db, id)).toEqual(before);
		expect(updateInvoice(db, id, input({ lines: [books] }), { revision: 3 })).toEqual({
			ok: true
		});
	});

	it('does not let the form of a draft overwrite the invoice that draft has become', () => {
		const { db, draft, input, get } = setup();
		const id = draft();
		// The form is opened and shows revision 1. In another window the draft is brought
		// down to one line and issued.
		const shown = get(id).revision;
		expect(updateInvoice(db, id, input({ lines: [books] }), { revision: 1 })).toEqual({
			ok: true
		});
		expect(issueInvoice(db, id, { revision: 2 })).toEqual({ ok: true, number: '2026-0001' });
		const before = stored(db, id);
		// The first window still has the form with both lines, and saves it.
		expect(updateInvoice(db, id, input(), { revision: shown })).toEqual(refused);
		expect(stored(db, id)).toEqual(before);
		expect(get(id)).toMatchObject({ status: 'issued', number: '2026-0001', revision: 3 });
		// € 39,98 + € 3,60
		expect(get(id).totals.total).toBe(4358);
	});

	it('does not issue a draft that was changed since it was shown', () => {
		const { db, draft, input, get } = setup();
		const id = draft();
		updateInvoice(db, id, input({ lines: [books] }));
		const before = stored(db, id);
		expect(issueInvoice(db, id, { revision: 1 })).toEqual(refused);
		expect(stored(db, id)).toEqual(before);
		expect(get(id)).toMatchObject({ status: 'draft', number: null, revision: 2 });
		expect(nextNumber(db, 2026)).toBe('2026-0001');
		expect(issueInvoice(db, id, { revision: 2 })).toEqual({ ok: true, number: '2026-0001' });
	});

	it('is the reason given before any other reason to refuse', () => {
		const { db, draft, issued, credit, input } = setup();
		// A draft that could not be issued anyway.
		expect(issueInvoice(db, draft({ lines: [] }), { revision: 2 })).toEqual(refused);
		// A change that could not be made anyway: another year, no lines, a credit note.
		const id = issued();
		const impossible = input({ invoiceDate: '2027-01-01', lines: [] });
		expect(updateInvoice(db, id, impossible, { revision: 1 })).toEqual(refused);
		credit(id);
		expect(updateInvoice(db, id, input(), { revision: 1 })).toEqual(refused);
		// Starting a credit note leaves the revision alone, so then that is the reason.
		expect(updateInvoice(db, id, input(), { revision: 2 })).toEqual({
			ok: false,
			reason: 'has-credit-note'
		});
	});

	it('does not count for an invoice that is no draft any more, or does not exist', () => {
		const { db, issued, input } = setup();
		const id = issued();
		expect(issueInvoice(db, id, { revision: 1 })).toEqual({ ok: false, reason: 'not-a-draft' });
		expect(issueInvoice(db, 999, { revision: 1 })).toEqual({ ok: false, reason: 'not-a-draft' });
		expect(updateInvoice(db, 999, input(), { revision: 1 })).toEqual({
			ok: false,
			reason: 'not-found'
		});
	});
});

describe('dating a draft on today', () => {
	it('moves the invoice date and what follows from it, not the delivery', () => {
		const { db, draft, get } = setup();
		const id = draft({ invoiceDate: '2026-12-20', deliveryDate: '2026-12-20' });
		const before = get(id);
		expect(dateDraft(db, id, '2027-01-02', { revision: 1 })).toEqual({ ok: true });
		expect(get(id)).toEqual({
			...before,
			invoiceDate: '2027-01-02',
			dueDate: '2027-01-16',
			revision: 2
		});
		// It counts with the invoices of the new year.
		expect(issueInvoice(db, id)).toEqual({ ok: true, number: '2027-0001' });
		expect(get(id).deliveryDate).toBe('2026-12-20');
	});

	it('never touches an issued invoice, and refuses a draft that was changed since', () => {
		const { db, draft, issued, input } = setup();
		const made = issued();
		const waiting = draft();
		updateInvoice(db, waiting, input({ reference: 'PO-13' }));
		const before = [stored(db, made), stored(db, waiting)];
		expect(dateDraft(db, made, '2027-01-02')).toEqual({ ok: false, reason: 'not-a-draft' });
		expect(dateDraft(db, waiting, '2027-01-02', { revision: 1 })).toEqual({
			ok: false,
			reason: 'changed-meanwhile'
		});
		expect(dateDraft(db, waiting, '2031-01-01')).toEqual({ ok: false, reason: 'year-unknown' });
		expect(dateDraft(db, 999, '2027-01-02')).toEqual({ ok: false, reason: 'not-a-draft' });
		expect([stored(db, made), stored(db, waiting)]).toEqual(before);
	});
});

describe('changing an issued invoice', () => {
	it('keeps its number and the moment it was issued', () => {
		const { db, draft, issued, input, get, row } = setup();
		const id = draft();
		issueInvoice(db, id, { now: new Date('2026-03-01T10:11:12.000Z') });
		issued();
		const now = new Date('2026-03-09T08:00:00.000Z');
		expect(updateInvoice(db, id, input({ reference: 'PO-13' }), { now })).toEqual({ ok: true });
		expect(get(id)).toMatchObject({ status: 'issued', number: '2026-0001', reference: 'PO-13' });
		expect(row(id)).toMatchObject({
			status: 'issued',
			number: '2026-0001',
			number_year: 2026,
			number_sequence: 1,
			issued_at: '2026-03-01T10:11:12.000Z',
			updated_at: '2026-03-09T08:00:00.000Z'
		});
		// The series does not move: the next invoice still follows the last one.
		expect(nextNumber(db, 2026)).toBe('2026-0003');
	});

	it('stores the new values and adds the invoice up again', () => {
		const { db, issued, input, get, row, summary } = setup();
		const id = issued();
		const travel: LineItem = {
			description: 'Reiskosten',
			quantity: 100,
			unitPrice: 2500,
			vat: 'zero'
		};
		const changed = input({
			invoiceDate: '2026-04-10',
			deliveryDate: '2026-04-01',
			reference: 'PO-13',
			note: 'Aangepast',
			lines: [books, travel]
		});
		expect(updateInvoice(db, id, changed)).toEqual({ ok: true });
		// € 39,98 at 9% is € 3,60 VAT; € 25,00 at 0%: € 64,98 + € 3,60 = € 68,58
		const expected = {
			subtotal: 6498,
			vat: [
				{ kind: 'low', percent: 9, rate: 9, base: 3998, amount: 360 },
				{ kind: 'zero', percent: 0, rate: 0, base: 2500, amount: 0 }
			],
			vatTotal: 360,
			total: 6858
		};
		const invoice = get(id);
		expect(invoice).toMatchObject({ ...changed, status: 'issued', number: '2026-0001' });
		expect(invoice.lines).toEqual([books, travel]);
		expect(invoice.totals).toEqual(expected);
		// 10 April + 14 days
		expect(invoice.dueDate).toBe('2026-04-24');
		expect(row(id)).toMatchObject({ subtotal: 6498, vat_total: 360, total: 6858 });
		// The 21% of before is gone from what the VAT return adds up.
		expect(
			db
				.prepare(
					'SELECT kind, percent, rate, base, amount FROM invoice_vat WHERE invoice_id = ? ORDER BY kind'
				)
				.all(id)
		).toEqual(expected.vat);
		expect(summary(id)).toMatchObject({
			invoiceDate: '2026-04-10',
			dueDate: '2026-04-24',
			total: 6858
		});
	});

	it('picks up the details of the business and of the client as they are now', () => {
		const { db, clientId, issued, input, get, summary } = setup();
		const id = issued();
		const moved: Company = { ...company, name: 'Nieuwe Naam', city: 'Elders', paymentTermDays: 30 };
		const renamed: ClientDetails = { ...client, name: 'Bakkerij De Vries', address: 'Nieuweweg 1' };
		saveCompany(db, moved);
		updateClient(db, clientId, renamed);
		expect(get(id)).toMatchObject({ seller: company, buyer: client, dueDate: '2026-03-15' });

		expect(updateInvoice(db, id, input())).toEqual({ ok: true });
		const invoice = get(id);
		expect(invoice.seller).toEqual(moved);
		expect(invoice.buyer).toEqual(renamed);
		// 1 March + 30 days
		expect(invoice.dueDate).toBe('2026-03-31');
		expect(invoice.totals).toEqual(totals);
		expect(summary(id).clientName).toBe('Bakkerij De Vries');

		// Once more they stand still until the invoice is changed again.
		saveCompany(db, company);
		updateClient(db, clientId, { ...renamed, paymentTermDays: 7 });
		expect(get(id)).toMatchObject({ seller: moved, buyer: renamed, dueDate: '2026-03-31' });
		expect(updateInvoice(db, id, input())).toEqual({ ok: true });
		// 1 March + 7 days: the term of the client goes before that of the business.
		expect(get(id)).toMatchObject({ seller: company, dueDate: '2026-03-08' });
	});

	it('can move to another client', () => {
		const { db, clientId, issued, input, get } = setup();
		const id = issued();
		const butcher: ClientDetails = { ...client, name: 'Slagerij Bakker', paymentTermDays: 30 };
		const other = createClient(db, butcher);
		expect(updateInvoice(db, id, input({ clientId: other }))).toEqual({ ok: true });
		expect(get(id)).toMatchObject({ clientId: other, buyer: butcher, dueDate: '2026-03-31' });
		expect(listInvoices(db, { clientId })).toEqual([]);
		expect(listInvoices(db, { clientId: other })).toMatchObject([
			{ id, clientName: 'Slagerij Bakker', number: '2026-0001' }
		]);
	});

	it('keeps charging VAT when the business has joined the KOR since', () => {
		const { db, draft, issued, input, get } = setup();
		const id = issued();
		const joined: Company = { ...company, name: 'Nieuwe Naam', vatScheme: 'kor' };
		saveCompany(db, joined);
		expect(updateInvoice(db, id, input({ lines: [hours] }))).toEqual({ ok: true });
		const invoice = get(id);
		expect(invoice.seller).toEqual({ ...joined, vatScheme: 'standard' });
		expect(invoice.lines).toEqual([hours]);
		// € 637,50 + € 133,88
		expect(invoice.totals).toMatchObject({ vatTotal: 13_388, total: 77_138 });
		// A new invoice follows the scheme of today.
		expect(get(draft()).totals).toMatchObject({ vatTotal: 0, total: 67_748 });
	});

	it('keeps leaving VAT out when the business has left the KOR since', () => {
		const { db, issued, input, get } = setup();
		saveCompany(db, { ...company, vatScheme: 'kor' });
		const id = issued();
		saveCompany(db, company);
		// The form of today would post lines with VAT; they do not fit this invoice.
		expect(updateInvoice(db, id, input({ lines: [hours, books] }))).toEqual({ ok: true });
		const invoice = get(id);
		expect(invoice.seller).toEqual({ ...company, vatScheme: 'kor' });
		expect(invoice.lines.map((line) => line.vat)).toEqual(['none', 'none']);
		expect(invoice.totals).toEqual({
			subtotal: 67_748,
			vat: [{ kind: 'none', percent: 0, rate: null, base: 67_748, amount: 0 }],
			vatTotal: 0,
			total: 67_748
		});
	});

	it('may be done to a paid invoice, which keeps its day of payment and what was paid', () => {
		const { db, issued, input, get } = setup();
		const id = issued();
		payInFull(db, id, '2026-03-10');
		expect(updateInvoice(db, id, input({ lines: [books] }))).toEqual({ ok: true });
		expect(get(id)).toMatchObject({
			payments: [{ paidOn: '2026-03-10', amount: 81_496 }],
			number: '2026-0001'
		});
		expect(get(id).totals.total).toBe(4358);
	});

	it('can move its date anywhere within the year of its number', () => {
		const { db, issued, input, get } = setup();
		const id = issued();
		for (const invoiceDate of ['2026-01-01', '2026-12-31']) {
			expect(updateInvoice(db, id, input({ invoiceDate }))).toEqual({ ok: true });
			expect(get(id)).toMatchObject({ invoiceDate, number: '2026-0001' });
		}
	});

	it.each([
		['2026-03-01', '2027-01-01'],
		['2026-03-01', '2027-12-31'],
		['2027-01-04', '2026-12-31']
	])('is refused when the date goes from %s to %s, another year', (from, to) => {
		const { db, issued, input, keepPdf } = setup();
		const id = issued({ invoiceDate: from });
		keepPdf(id);
		const before = stored(db, id);
		expect(updateInvoice(db, id, input({ invoiceDate: to, reference: 'PO-13' }))).toEqual({
			ok: false,
			reason: 'other-year'
		});
		expect(stored(db, id)).toEqual(before);
	});

	it('throws on a date in a year without tax rules, and changes nothing', () => {
		const { db, issued, input, keepPdf } = setup();
		const id = issued();
		keepPdf(id);
		const before = stored(db, id);
		for (const invoiceDate of ['2025-12-31', '2028-01-01']) {
			expect(() => updateInvoice(db, id, input({ invoiceDate, reference: 'PO-13' }))).toThrow(
				RangeError
			);
		}
		expect(stored(db, id)).toEqual(before);
	});

	const blocked: [string, (context: Context) => Partial<DraftInput>, Blocker[]][] = [
		['no line is left', () => ({ lines: [] }), [{ kind: 'no-lines' }]],
		[
			'it would end below zero',
			() => ({ lines: [{ ...hours, quantity: -100 }] }),
			[{ kind: 'negative-total' }]
		],
		[
			'VAT is reversed and the client has no VAT id',
			() => ({ lines: [{ ...hours, vat: 'reverse-low' }] }),
			[{ kind: 'client-vat-id' }]
		],
		[
			'the business details are no longer complete',
			({ db }) => {
				saveCompany(db, { ...company, iban: '', kvk: '' });
				return {};
			},
			[{ kind: 'company', missing: ['kvk', 'iban'] }]
		],
		[
			// The invoice keeps charging VAT, and an invoice with VAT states the VAT id.
			'the business has joined the KOR and dropped its VAT id',
			({ db }) => {
				saveCompany(db, { ...company, vatScheme: 'kor', vatId: '' });
				return {};
			},
			[{ kind: 'company', missing: ['vatId'] }]
		],
		[
			'the address of the client was removed',
			({ db, clientId }) => {
				updateClient(db, clientId, { ...client, address: '' });
				return {};
			},
			[{ kind: 'client', missing: ['address'] }]
		],
		[
			'it moves to a client without an address',
			({ db }) => ({
				clientId: createClient(db, { ...client, address: '', postcode: '', city: '' })
			}),
			[{ kind: 'client', missing: ['address', 'postcode', 'city'] }]
		]
	];

	it.each(blocked)('is refused when %s, and stays as it was', (_name, arrange, blockers) => {
		const context = setup();
		const { db, issued, input, get, keepPdf } = context;
		const id = issued();
		keepPdf(id);
		const changes = arrange(context);
		const before = stored(db, id);
		const shown = get(id);
		expect(updateInvoice(db, id, input({ reference: 'PO-13', note: '', ...changes }))).toEqual({
			ok: false,
			reason: 'blocked',
			blockers
		});
		expect(stored(db, id)).toEqual(before);
		expect(get(id)).toEqual(shown);
	});

	it('is refused once the invoice has a credit note, also one that is still a draft', () => {
		const { db, issued, credit, input, keepPdf } = setup();
		const id = issued();
		keepPdf(id);
		const noteId = credit(id);
		const before = stored(db, id);
		const refused = { ok: false, reason: 'has-credit-note' };
		expect(updateInvoice(db, id, input({ lines: [books] }))).toEqual(refused);
		expect(stored(db, id)).toEqual(before);
		expect(issueInvoice(db, noteId).ok).toBe(true);
		expect(updateInvoice(db, id, input({ lines: [books] }))).toEqual(refused);
		// Not even a change that leaves the amounts alone.
		expect(updateInvoice(db, id, input({ note: 'x' }))).toEqual(refused);
		expect(stored(db, id)).toEqual(before);
	});

	it('is possible again after its draft credit note was deleted', () => {
		const { db, issued, credit, input, get } = setup();
		const id = issued();
		const noteId = credit(id);
		expect(deleteInvoice(db, noteId).ok).toBe(true);
		expect(get(id).creditedBy).toBeNull();
		expect(updateInvoice(db, id, input({ lines: [books] }))).toEqual({ ok: true });
		expect(get(id).totals.total).toBe(4358);
	});

	it('is refused for an invoice that does not exist', () => {
		const { db, input } = setup();
		expect(updateInvoice(db, 999, input())).toEqual({ ok: false, reason: 'not-found' });
		expect(db.prepare('SELECT count(*) FROM invoice').pluck().get()).toBe(0);
		expect(db.prepare('SELECT count(*) FROM invoice_line').pluck().get()).toBe(0);
	});

	// Whether the client exists is for the caller to check; this is what happens if not.
	it('throws on a client that does not exist, and changes nothing', () => {
		const { db, issued, draft, input, keepPdf } = setup();
		const id = issued();
		const waiting = draft();
		keepPdf(id);
		const before = [stored(db, id), stored(db, waiting)];
		for (const target of [id, waiting]) {
			expect(() =>
				updateInvoice(db, target, input({ clientId: 999, reference: 'PO-13' }))
			).toThrow();
		}
		expect([stored(db, id), stored(db, waiting)]).toEqual(before);
		expect(() => draft({ clientId: 999 })).toThrow();
		expect(db.prepare('SELECT count(*) FROM invoice').pluck().get()).toBe(2);
	});

	it('leaves other invoices alone', () => {
		const { db, issued, draft, input } = setup();
		const id = issued();
		const other = issued();
		const waiting = draft();
		const before = [stored(db, other), stored(db, waiting)];
		expect(updateInvoice(db, id, input({ lines: [books] }))).toEqual({ ok: true });
		expect([stored(db, other), stored(db, waiting)]).toEqual(before);
	});
});

describe('changing an issued credit note', () => {
	it('keeps its number and its client, and lowers what it takes back', () => {
		const { db, clientId, issued, issuedCredit, input, get, summary } = setup();
		const id = issued();
		const noteId = issuedCredit(id);
		expect(summary(id).creditedTotal).toBe(-81_496);
		const other = createClient(db, { ...client, name: 'Slagerij Bakker' });
		const changed = input({
			clientId: other,
			invoiceDate: '2026-03-06',
			lines: [{ ...books, quantity: -200 }]
		});
		expect(updateInvoice(db, noteId, changed)).toEqual({ ok: true });
		const note = get(noteId);
		expect(note).toMatchObject({
			status: 'issued',
			number: '2026-0002',
			clientId,
			invoiceDate: '2026-03-06',
			buyer: client
		});
		// € 39,98 + € 3,60 = € 43,58
		expect(note.totals.total).toBe(-4358);
		expect(summary(id).creditedTotal).toBe(-4358);
		expect(get(id).creditedBy).toEqual({ id: noteId, number: '2026-0002', total: -4358 });
	});

	const turned = [
		{ ...hours, quantity: -750 },
		{ ...books, quantity: -200 }
	];
	const refused: [string, Partial<DraftInput>, Blocker][] = [
		[
			// 8 hours instead of the 7,5 of the invoice
			'it takes back more than the invoice charged',
			{ lines: [{ ...hours, quantity: -800 }] },
			{ kind: 'credit-too-large' }
		],
		['it no longer ends below zero', { lines: [books] }, { kind: 'credit-not-negative' }],
		[
			'it is dated before its invoice',
			{ invoiceDate: '2026-02-28', lines: turned },
			{ kind: 'credit-before-invoice' }
		],
		['no line is left', { lines: [] }, { kind: 'no-lines' }]
	];

	it.each(refused)('is refused when %s, and stays as it was', (_name, changes, blocker) => {
		const { db, issued, issuedCredit, input, keepPdf } = setup();
		const noteId = issuedCredit(issued());
		keepPdf(noteId);
		const before = stored(db, noteId);
		expect(updateInvoice(db, noteId, input(changes))).toEqual({
			ok: false,
			reason: 'blocked',
			blockers: [blocker]
		});
		expect(stored(db, noteId)).toEqual(before);
	});

	it('is refused when its date leaves the year of its number', () => {
		const { db, issued, issuedCredit, input } = setup();
		const noteId = issuedCredit(issued());
		const before = stored(db, noteId);
		expect(updateInvoice(db, noteId, input({ invoiceDate: '2027-01-01', lines: turned }))).toEqual({
			ok: false,
			reason: 'other-year'
		});
		expect(stored(db, noteId)).toEqual(before);
	});
});

describe('kept in the database itself', () => {
	it('refuses to delete an issued invoice', () => {
		const { db, issued } = setup();
		const id = issued();
		const before = stored(db, id);
		expect(() => db.prepare('DELETE FROM invoice WHERE id = ?').run(id)).toThrow(
			/An issued invoice cannot be deleted/
		);
		expect(() => db.prepare('DELETE FROM invoice').run()).toThrow(
			/An issued invoice cannot be deleted/
		);
		expect(stored(db, id)).toEqual(before);
	});

	it('refuses to make an issued invoice a draft again', () => {
		const { db, issued } = setup();
		const id = issued();
		const before = stored(db, id);
		expect(() => db.prepare("UPDATE invoice SET status = 'draft' WHERE id = ?").run(id)).toThrow(
			/An issued invoice cannot become a draft again/
		);
		expect(() => db.prepare("UPDATE invoice SET status = 'draft'").run()).toThrow(
			/An issued invoice cannot become a draft again/
		);
		expect(stored(db, id)).toEqual(before);
	});

	// These leave nothing behind that a draft may not have, so only the triggers stand in
	// the way. Which of the two speaks first is up to SQLite.
	it.each([
		`UPDATE invoice SET status = 'draft', number = NULL, number_year = NULL,
			number_sequence = NULL, paid_on = NULL WHERE id = @id`,
		`UPDATE invoice SET status = 'draft', number = NULL, number_year = NULL,
			number_sequence = NULL, due_date = NULL, seller = NULL, buyer = NULL, subtotal = NULL,
			vat_total = NULL, total = NULL, issued_at = NULL, paid_on = NULL WHERE id = @id`
	])('refuses to turn an issued invoice back into a complete draft: %s', (sql) => {
		const { db, issued } = setup();
		const id = issued();
		const before = stored(db, id);
		expect(() => db.prepare(sql).run({ id })).toThrow(
			/An issued invoice (cannot become a draft again|keeps its number)/
		);
		expect(stored(db, id)).toEqual(before);
	});

	it.each([
		"UPDATE invoice SET number = '2026-0099' WHERE id = @id",
		'UPDATE invoice SET number_sequence = 99 WHERE id = @id',
		"UPDATE invoice SET number = '2026-0099', number_sequence = 99 WHERE id = @id",
		// A number of another year, with the date moved along so that the two still agree.
		`UPDATE invoice SET number = '2027-0001', number_year = 2027, invoice_date = '2027-03-01'
			WHERE id = @id`,
		'UPDATE invoice SET number_year = 2027 WHERE id = @id',
		'UPDATE invoice SET number_year = NULL WHERE id = @id',
		'UPDATE invoice SET number = NULL WHERE id = @id',
		'UPDATE invoice SET number_sequence = NULL WHERE id = @id',
		// The number of another invoice, and the two swapped in one statement.
		'UPDATE invoice SET number = (SELECT number FROM invoice WHERE id = @other) WHERE id = @id',
		`UPDATE OR REPLACE invoice SET number = (SELECT number FROM invoice WHERE id = @other)
			WHERE id = @id`,
		`UPDATE invoice SET
			number = CASE id WHEN @id THEN '2026-0002' ELSE '2026-0001' END,
			number_sequence = CASE id WHEN @id THEN 2 ELSE 1 END
			WHERE id IN (@id, @other)`
	])('refuses to give an issued invoice another number: %s', (sql) => {
		const { db, issued } = setup();
		const id = issued();
		const other = issued();
		const before = [stored(db, id), stored(db, other)];
		expect(() => db.prepare(sql).run(sql.includes('@other') ? { id, other } : { id })).toThrow(
			/An issued invoice keeps its number/
		);
		expect([stored(db, id), stored(db, other)]).toEqual(before);
	});

	it('lets an issued invoice be written again with the number it has', () => {
		const { db, issued, row } = setup();
		const id = issued();
		db.prepare(
			`UPDATE invoice SET number = '2026-0001', number_year = 2026, number_sequence = 1,
				reference = 'x' WHERE id = ?`
		).run(id);
		expect(row(id)).toMatchObject({ number: '2026-0001', reference: 'x' });
	});

	it('refuses a status that is neither draft nor issued', () => {
		const { db, issued, draft } = setup();
		for (const id of [issued(), draft()]) {
			const before = stored(db, id);
			expect(() =>
				db.prepare("UPDATE invoice SET status = 'final' WHERE id = ?").run(id)
			).toThrow();
			expect(() => db.prepare('UPDATE invoice SET status = NULL WHERE id = ?').run(id)).toThrow();
			expect(stored(db, id)).toEqual(before);
		}
	});

	// REPLACE removes the row that is in the way. Stuiver opens the database with
	// recursive_triggers on, so that this counts as deleting it.
	it('refuses to overwrite an issued invoice with INSERT OR REPLACE', () => {
		const { db, clientId, issued } = setup();
		const id = issued();
		const before = stored(db, id);
		expect(() =>
			db
				.prepare(
					`INSERT OR REPLACE INTO invoice (id, client_id, invoice_date, delivery_date, created_at,
						updated_at)
					 VALUES (?, ?, '2026-04-01', '2026-04-01', 'x', 'x')`
				)
				.run(id, clientId)
		).toThrow(/An issued invoice cannot be deleted/);
		expect(stored(db, id)).toEqual(before);
	});

	it('refuses to overwrite an issued invoice with UPDATE OR REPLACE', () => {
		const { db, issued, draft } = setup();
		const id = issued();
		const other = draft();
		const before = [stored(db, id), stored(db, other)];
		expect(() =>
			db.prepare('UPDATE OR REPLACE invoice SET id = ? WHERE id = ?').run(id, other)
		).toThrow(/An issued invoice cannot be deleted/);
		expect([stored(db, id), stored(db, other)]).toEqual(before);
	});

	it.each([
		`UPDATE OR REPLACE invoice SET status = 'issued', number = '2026-0001', number_year = 2026,
			number_sequence = 1, due_date = '2026-03-15', seller = '{}', buyer = '{}', subtotal = 0,
			vat_total = 0, total = 0, issued_at = 'x' WHERE id = @other`,
		`INSERT OR REPLACE INTO invoice (client_id, status, number, number_year, number_sequence,
			invoice_date, delivery_date, due_date, seller, buyer, subtotal, vat_total, total,
			issued_at, created_at, updated_at)
		 SELECT client_id, 'issued', '2026-0001', 2026, 1, invoice_date, delivery_date,
			'2026-03-15', '{}', '{}', 0, 0, 0, 'x', 'x', 'x' FROM invoice WHERE id = @other`
	])('refuses to hand the number of an issued invoice to another one: %s', (sql) => {
		const { db, issued, draft } = setup();
		const id = issued();
		const other = draft();
		const before = [stored(db, id), stored(db, other)];
		expect(() => db.prepare(sql).run({ other })).toThrow(/An issued invoice cannot be deleted/);
		expect([stored(db, id), stored(db, other)]).toEqual(before);
		expect(db.prepare('SELECT count(*) FROM invoice').pluck().get()).toBe(2);
	});

	it.each([
		// The number says which year the invoice is of.
		"UPDATE invoice SET invoice_date = '2027-03-01' WHERE id = @id",
		"UPDATE invoice SET invoice_date = '2025-12-31' WHERE id = @id",
		// What issuing wrote stays filled in.
		'UPDATE invoice SET due_date = NULL WHERE id = @id',
		'UPDATE invoice SET seller = NULL WHERE id = @id',
		'UPDATE invoice SET buyer = NULL WHERE id = @id',
		"UPDATE invoice SET seller = 'geen json' WHERE id = @id",
		'UPDATE invoice SET subtotal = NULL WHERE id = @id',
		'UPDATE invoice SET vat_total = NULL WHERE id = @id',
		'UPDATE invoice SET total = NULL WHERE id = @id',
		'UPDATE invoice SET issued_at = NULL WHERE id = @id',
		// The total is what the invoice charges plus the VAT.
		'UPDATE invoice SET total = total + 1 WHERE id = @id',
		'UPDATE invoice SET subtotal = subtotal + 1 WHERE id = @id',
		'UPDATE invoice SET vat_total = vat_total - 1 WHERE id = @id',
		'UPDATE invoice SET subtotal = 0, vat_total = 0 WHERE id = @id',
		// An invoice is not its own credit note.
		'UPDATE invoice SET credit_for_id = id WHERE id = @id',
		'UPDATE invoice SET revision = 0 WHERE id = @id'
	])('refuses on an issued invoice: %s', (sql) => {
		const { db, issued } = setup();
		const id = issued();
		const before = stored(db, id);
		expect(() => db.prepare(sql).run({ id })).toThrow(/CHECK constraint failed/);
		expect(stored(db, id)).toEqual(before);
	});

	it('takes payments only for an issued invoice, and never changes one', () => {
		const { db, draft, issued, issuedCredit, credit } = setup();
		const insert = db.prepare(
			"INSERT INTO payment (invoice_id, paid_on, amount, created_at) VALUES (?, '2026-03-10', ?, 'x')"
		);
		for (const id of [draft(), issuedCredit(issued()), credit(issued())]) {
			expect(() => insert.run(id, 100)).toThrow(/Only an issued invoice can be paid/);
		}
		const paid = issued();
		expect(() => insert.run(paid, 0)).toThrow(/CHECK constraint failed/);
		insert.run(paid, 100);
		expect(() => db.prepare('UPDATE payment SET amount = 200').run()).toThrow(
			/A payment is not changed/
		);
		// Nor does a paid invoice become the credit note of another one.
		const other = issued();
		const before = stored(db, paid);
		expect(() =>
			db.prepare('UPDATE invoice SET credit_for_id = ? WHERE id = ?').run(other, paid)
		).toThrow(/A paid invoice cannot become a credit note/);
		expect(stored(db, paid)).toEqual(before);
	});

	it('lets the amounts be written when they agree', () => {
		const { db, issued, row } = setup();
		const id = issued();
		db.prepare('UPDATE invoice SET subtotal = 100, vat_total = 21, total = 121 WHERE id = ?').run(
			id
		);
		expect(row(id)).toMatchObject({ total: 121 });
	});

	// Everything issuing writes, as SQL. The number has to be the year and the sequence
	// written out, the way formatInvoiceNumber does.
	const issueByHand = (number: string) =>
		`UPDATE invoice SET status = 'issued', number = ${number}, number_year = @year,
			number_sequence = @sequence, due_date = '2026-03-15', seller = '{}', buyer = '{}',
			subtotal = 0, vat_total = 0, total = 0, issued_at = 'x' WHERE id = @id`;

	it.each([
		["'2026-0002'", 2026, 1],
		["'2026-1'", 2026, 1],
		["'2026-00001'", 2026, 1],
		["'2027-0001'", 2026, 1],
		["'2026-0001'", 2026, 10_001],
		["'2026-1000'", 2026, 10_000],
		["'F2026-0001'", 2026, 1],
		["''", 2026, 1],
		['NULL', 2026, 1]
	])('refuses the number %s for year %s and sequence %s', (number, year, sequence) => {
		const { db, draft } = setup();
		const id = draft();
		const before = stored(db, id);
		expect(() => db.prepare(issueByHand(number)).run({ id, year, sequence })).toThrow(
			/CHECK constraint failed/
		);
		expect(stored(db, id)).toEqual(before);
	});

	it.each([
		["'2026-0001'", 2026, 1],
		["'2026-0038'", 2026, 38],
		["'2026-9999'", 2026, 9999],
		["'2026-10000'", 2026, 10_000],
		["'2026-999999999'", 2026, 999_999_999]
	])('takes the number %s for year %s and sequence %s', (number, year, sequence) => {
		const { db, draft, get } = setup();
		const id = draft();
		db.prepare(issueByHand(number)).run({ id, year, sequence });
		expect(get(id)).toMatchObject({ status: 'issued', number: number.slice(1, -1) });
	});

	it.each([
		"UPDATE invoice SET number = '2026-0001' WHERE id = @id",
		'UPDATE invoice SET number_year = 2026 WHERE id = @id',
		'UPDATE invoice SET number_sequence = 1 WHERE id = @id',
		"UPDATE invoice SET paid_on = '2026-03-10' WHERE id = @id",
		"UPDATE invoice SET paid_on = '2026-03-10', paid_amount = 0 WHERE id = @id",
		'UPDATE invoice SET paid_amount = 0 WHERE id = @id',
		'UPDATE invoice SET credit_for_id = id WHERE id = @id',
		'UPDATE invoice SET revision = 0 WHERE id = @id',
		"UPDATE invoice SET status = 'issued' WHERE id = @id"
	])('refuses on a draft: %s', (sql) => {
		const { db, draft } = setup();
		const id = draft();
		const before = stored(db, id);
		expect(() => db.prepare(sql).run({ id })).toThrow(/CHECK constraint failed/);
		expect(stored(db, id)).toEqual(before);
	});

	it('leaves a draft free to change and delete', () => {
		const { db, draft, get } = setup();
		const id = draft();
		db.prepare("UPDATE invoice SET reference = 'x' WHERE id = ?").run(id);
		db.prepare('UPDATE invoice_line SET unit_price = 100 WHERE invoice_id = ?').run(id);
		expect(get(id).reference).toBe('x');
		db.prepare('DELETE FROM invoice_line WHERE invoice_id = ?').run(id);
		db.prepare('DELETE FROM invoice WHERE id = ?').run(id);
		expect(getInvoice(db, id)).toBeUndefined();
	});

	it('still lets drafts be deleted next to an issued invoice', () => {
		const { db, issued, draft } = setup();
		const id = issued();
		const waiting = draft();
		expect(deleteInvoice(db, waiting).ok).toBe(true);
		expect(listInvoices(db).map((row) => row.id)).toEqual([id]);
	});
});

describe('removing an issued invoice', () => {
	const count = (db: ReturnType<typeof setup>['db'], table: string) =>
		db.prepare(`SELECT count(*) FROM ${table}`).pluck().get();

	it('removes the invoice with its lines, its VAT and the PDFs that were kept', () => {
		const { db, issued, input, keepPdf, get } = setup();
		const id = issued();
		keepPdf(id);
		expect(updateInvoice(db, id, input({ note: 'Anders' }))).toEqual({ ok: true });
		keepPdf(id);
		expect(count(db, 'invoice_pdf')).toBe(2);

		expect(deleteInvoice(db, id)).toEqual({ ok: true });
		expect(get(id)).toBeUndefined();
		for (const table of ['invoice', 'invoice_line', 'invoice_vat', 'invoice_pdf']) {
			expect(count(db, table)).toBe(0);
		}
		expect(listInvoices(db)).toEqual([]);
		expect(turnoverOfYear(db, 2026)).toBe(0);
	});

	it('leaves the other invoices and their PDFs alone', () => {
		const { db, issued, keepPdf, pdf, row } = setup();
		const first = issued();
		const second = issued();
		const revision = keepPdf(first, 'first');
		keepPdf(second, 'second');
		const before = row(first);
		expect(deleteInvoice(db, second)).toEqual({ ok: true });
		expect(row(first)).toEqual(before);
		expect(pdf(first, revision)).toBe('first');
		expect(count(db, 'invoice_pdf')).toBe(1);
	});

	it('gives the number out again when it was the last one of the year', () => {
		const { db, issued, get } = setup();
		issued();
		const last = issued();
		expect(get(last).number).toBe('2026-0002');
		expect(deleteInvoice(db, last)).toEqual({ ok: true });
		expect(nextNumber(db, 2026)).toBe('2026-0002');
		expect(get(issued()).number).toBe('2026-0002');
	});

	it('leaves a gap when a later invoice exists', () => {
		const { db, issued, get } = setup();
		const first = issued();
		issued();
		expect(deleteInvoice(db, first)).toEqual({ ok: true });
		expect(get(issued()).number).toBe('2026-0003');
		expect(listInvoices(db).map((invoice) => invoice.number)).toEqual(['2026-0003', '2026-0002']);
	});

	it('does not go back before the number set under Settings', () => {
		const { db, issued } = setup();
		const id = issued();
		expect(setNextSequence(db, 2026, 10)).toBe(true);
		expect(deleteInvoice(db, id)).toEqual({ ok: true });
		expect(nextNumber(db, 2026)).toBe('2026-0010');
	});

	it('removes a paid invoice as well', () => {
		const { db, issued, get } = setup();
		const id = issued();
		expect(payInFull(db, id, '2026-03-10')).toMatchObject({ ok: true });
		expect(deleteInvoice(db, id)).toEqual({ ok: true });
		expect(get(id)).toBeUndefined();
	});

	it('is refused while the invoice has a credit note, issued or still a draft', () => {
		const { db, issued, credit, issuedCredit, row } = setup();
		const withDraft = issued();
		credit(withDraft);
		const withNote = issued();
		issuedCredit(withNote);
		const before = [row(withDraft), row(withNote)];
		expect(deleteInvoice(db, withDraft)).toEqual({ ok: false, reason: 'has-credit-note' });
		expect(deleteInvoice(db, withNote)).toEqual({ ok: false, reason: 'has-credit-note' });
		expect([row(withDraft), row(withNote)]).toEqual(before);
	});

	it('removes an issued credit note, after which the invoice is open in full and can go too', () => {
		const { db, issued, issuedCredit, get, summary } = setup();
		const id = issued();
		const noteId = issuedCredit(id);
		expect(summary(id).creditedTotal).toBe(-totals.total);

		expect(deleteInvoice(db, noteId)).toEqual({ ok: true });
		expect(get(id).creditedBy).toBeNull();
		expect(summary(id).creditedTotal).toBe(0);
		// The invoice can be changed again, and gets a new credit note when asked.
		expect(updateInvoice(db, id, { ...get(id), note: 'Toch niet' })).toEqual({ ok: true });
		expect(deleteInvoice(db, id)).toEqual({ ok: true });
		expect(count(db, 'invoice')).toBe(0);
	});

	it('is refused for an invoice that was changed since the screen was shown', () => {
		const { db, issued, input, get, row } = setup();
		const id = issued();
		const shown = get(id).revision;
		expect(updateInvoice(db, id, input({ note: 'Anders' }))).toEqual({ ok: true });
		const before = row(id);
		expect(deleteInvoice(db, id, { revision: shown })).toEqual({
			ok: false,
			reason: 'changed-meanwhile'
		});
		expect(row(id)).toEqual(before);
		expect(deleteInvoice(db, id, { revision: get(id).revision })).toEqual({ ok: true });
	});

	it('says so when there is no such invoice', () => {
		const { db } = setup();
		expect(deleteInvoice(db, 99)).toEqual({ ok: false, reason: 'not-found' });
	});

	it('does not leave the database open to deleting other invoices', () => {
		const { db, issued, row } = setup();
		const first = issued();
		const second = issued();
		expect(deleteInvoice(db, second)).toEqual({ ok: true });
		const before = row(first);
		expect(before.removing).toBe(0);
		expect(() => db.prepare('DELETE FROM invoice WHERE id = ?').run(first)).toThrow(
			/An issued invoice cannot be deleted/
		);
		expect(row(first)).toEqual(before);
	});
});

describe('addPayment and removePayment', () => {
	const pay = (amount: number, paidOn = '2026-03-10') => ({ paidOn, amount });

	it('keeps several payments of an invoice, the oldest first', () => {
		const { db, issued, get, summary } = setup();
		const id = issued();
		expect(get(id).payments).toEqual([]);
		addPayment(db, id, pay(1496, '2026-03-12'));
		addPayment(db, id, pay(80_000, '2026-03-10'));
		expect(get(id).payments.map(({ paidOn, amount }) => [paidOn, amount])).toEqual([
			['2026-03-10', 80_000],
			['2026-03-12', 1496]
		]);
		expect(summary(id)).toMatchObject({ paidAmount: 81_496 });
	});

	it('removes one payment, only through its own invoice, and never gives its id again', () => {
		const { db, issued, get } = setup();
		const id = issued();
		const other = issued();
		addPayment(db, id, pay(100));
		const last = addPayment(db, id, pay(200));
		if (!last.ok) throw new Error(last.reason);
		expect(removePayment(db, other, last.id)).toBe(false);
		expect(removePayment(db, id, last.id)).toBe(true);
		expect(removePayment(db, id, last.id)).toBe(false);
		expect(get(id).payments.map((payment) => payment.amount)).toEqual([100]);
		const next = addPayment(db, id, pay(300));
		expect(next.ok && next.id).toBeGreaterThan(last.id);
	});

	it('refuses a second entry from a screen that did not show the first', () => {
		const { db, issued, get } = setup();
		const id = issued();
		expect(addPayment(db, id, pay(100), { seen: '' })).toMatchObject({ ok: true });
		expect(addPayment(db, id, pay(100), { seen: '' })).toEqual({
			ok: false,
			reason: 'changed-meanwhile'
		});
		expect(get(id).payments).toHaveLength(1);
	});

	it('pays back no more than the client paid too much', () => {
		const { db, issued, issuedCredit, summary } = setup();
		const id = issued();
		const refused = { ok: false, reason: 'more-than-owed' };
		expect(addPayment(db, id, pay(-1))).toEqual(refused);
		addPayment(db, id, pay(81_496));
		issuedCredit(id);
		expect(addPayment(db, id, pay(-81_497))).toEqual(refused);
		expect(addPayment(db, id, pay(-1496, '2026-03-20'))).toMatchObject({ ok: true });
		expect(invoiceState(summary(id), '2026-03-20')).toBe('refund');
		expect(addPayment(db, id, pay(-80_000, '2026-03-21'))).toMatchObject({ ok: true });
		expect(summary(id)).toMatchObject({ paidAmount: 0 });
		expect(invoiceState(summary(id), '2026-03-21')).toBe('credited');
	});

	// Undoing used to leave nothing to enter on a credited invoice.
	it('lets money be entered again after it was removed from a credited invoice', () => {
		const { db, issued, issuedCredit, get, summary } = setup();
		const id = issued();
		addPayment(db, id, pay(81_496));
		issuedCredit(id);
		undoPayments(db, id);
		expect(invoiceState(summary(id), '2026-03-20')).toBe('credited');
		expect(addPayment(db, id, pay(81_496))).toMatchObject({ ok: true });
		expect(get(id).payments).toHaveLength(1);
		expect(invoiceState(summary(id), '2026-03-20')).toBe('refund');
	});

	it('leaves what the invoice says as it was', () => {
		const { db, issued, keepPdf, get } = setup();
		const id = issued();
		keepPdf(id);
		const { payments: _payments, ...before } = get(id);
		const kept = stored(db, id).pdf;
		addPayment(db, id, pay(81_496));
		expect(get(id)).toMatchObject(before);
		expect(stored(db, id).pdf).toEqual(kept);
	});

	it('goes with the invoice when that is removed', () => {
		const { db, issued } = setup();
		const id = issued();
		addPayment(db, id, pay(100));
		expect(deleteInvoice(db, id)).toEqual({ ok: true });
		expect(db.prepare('SELECT COUNT(*) FROM payment').pluck().get()).toBe(0);
	});

	it('refuses drafts, credit notes and unknown invoices', () => {
		const { db, draft, issued, credit, issuedCredit } = setup();
		const refused = { ok: false, reason: 'not-payable' };
		for (const id of [draft(), credit(issued()), issuedCredit(issued()), 999]) {
			expect(addPayment(db, id, pay(100))).toEqual(refused);
		}
	});

	it('throws on something that is not a date or not an amount', () => {
		const { db, issued, get } = setup();
		const id = issued();
		expect(() => addPayment(db, id, pay(100, '2026-02-30'))).toThrow(RangeError);
		expect(() => addPayment(db, id, pay(100, '10-03-2026'))).toThrow(RangeError);
		expect(() => addPayment(db, id, pay(0))).toThrow(RangeError);
		expect(() => addPayment(db, id, pay(1.5))).toThrow(RangeError);
		expect(get(id).payments).toEqual([]);
	});
});

describe('what was paid on an invoice', () => {
	// 1 × € 100,00 at 21% is € 121,00 with VAT; ten of them come to € 1.210,00.
	const one: LineItem = { description: 'Werk', quantity: 100, unitPrice: 10_000, vat: 'high' };
	const ten: LineItem = { ...one, quantity: 1000 };
	// Invoices of 1 March are due on 15 March.
	const notDue = '2026-03-10';
	const overdue = '2026-03-16';

	it('stays as it was when the invoice is raised afterwards: the rest is open again', () => {
		const { db, issued, input, get, summary } = setup();
		const id = issued({ lines: [one] });
		payInFull(db, id, '2026-03-05');
		expect(summary(id)).toMatchObject({ total: 12_100, paidAmount: 12_100 });
		expect(invoiceState(summary(id), overdue)).toBe('paid');
		expect(outstandingOf(listInvoices(db), overdue)).toEqual({ outstanding: 0, late: 0 });

		expect(updateInvoice(db, id, input({ lines: [ten] }))).toEqual({ ok: true });
		expect(get(id).payments).toMatchObject([{ paidOn: '2026-03-05', amount: 12_100 }]);
		expect(summary(id)).toMatchObject({ total: 121_000, paidAmount: 12_100 });
		// € 1.210,00 − € 121,00 = € 1.089,00
		expect(openAmount(summary(id))).toBe(108_900);
		expect(invoiceState(summary(id), notDue)).toBe('open');
		expect(invoiceState(summary(id), overdue)).toBe('late');
		expect(outstandingOf(listInvoices(db), notDue)).toEqual({ outstanding: 108_900, late: 0 });
		expect(outstandingOf(listInvoices(db), overdue)).toEqual({
			outstanding: 108_900,
			late: 108_900
		});

		// Paying the rest keeps the first payment and its date.
		payInFull(db, id, '2026-03-20');
		expect(get(id).payments).toMatchObject([
			{ paidOn: '2026-03-05', amount: 12_100 },
			{ paidOn: '2026-03-20', amount: 108_900 }
		]);
		expect(openAmount(summary(id))).toBe(0);
		expect(invoiceState(summary(id), overdue)).toBe('paid');
		expect(outstandingOf(listInvoices(db), overdue)).toEqual({ outstanding: 0, late: 0 });
	});

	it('stays as it was when the invoice is lowered afterwards: the difference goes back', () => {
		const { db, issued, input, summary } = setup();
		const id = issued({ lines: [ten] });
		payInFull(db, id, '2026-03-05');
		expect(updateInvoice(db, id, input({ lines: [one] }))).toEqual({ ok: true });
		expect(summary(id)).toMatchObject({ total: 12_100, paidAmount: 121_000 });
		expect(openAmount(summary(id))).toBe(0);
		expect(owedBack(summary(id))).toBe(108_900);
		expect(invoiceState(summary(id), overdue)).toBe('refund');
	});

	it('is everything again once the payment is undone', () => {
		const { db, issued, input, summary } = setup();
		const id = issued({ lines: [one] });
		payInFull(db, id, '2026-03-05');
		updateInvoice(db, id, input({ lines: [ten] }));
		undoPayments(db, id);
		expect(summary(id)).toMatchObject({ paidAmount: 0 });
		expect(openAmount(summary(id))).toBe(121_000);
	});

	it('is the total less what an issued credit note took back', () => {
		const { db, issued, credit, issuedCredit, input, get, summary } = setup();
		// Another invoice, credited in full: its credit note does not come into this.
		const other = issued();
		issuedCredit(other);
		const id = issued();
		const noteId = credit(id);
		updateInvoice(
			db,
			noteId,
			input({ invoiceDate: '2026-03-05', lines: [{ ...books, quantity: -200 }] })
		);
		// A credit note that is still a draft has taken nothing back yet.
		payInFull(db, id, '2026-03-10');
		expect(summary(id).paidAmount).toBe(81_496);
		undoPayments(db, id);

		expect(issueInvoice(db, noteId).ok).toBe(true);
		expect(openAmount(summary(id))).toBe(77_138);
		payInFull(db, id, '2026-03-10');
		// € 814,96 − € 43,58 = € 771,38
		expect(summary(id)).toMatchObject({ paidAmount: 77_138, creditedTotal: -4358 });
		expect(openAmount(summary(id))).toBe(0);
		expect(invoiceState(summary(id), overdue)).toBe('paid');
		expect(summary(other)).toMatchObject({ paidAmount: 0 });
	});

	it('is not lowered by a credit note that comes after the payment', () => {
		const { db, issued, issuedCredit, summary } = setup();
		const id = issued();
		payInFull(db, id, '2026-03-10');
		issuedCredit(id);
		expect(summary(id)).toMatchObject({ paidAmount: 81_496, creditedTotal: -81_496 });
		expect(openAmount(summary(id))).toBe(0);
		expect(invoiceState(summary(id), overdue)).toBe('refund');
	});

	it('leaves the rest open again when the credit note is made smaller afterwards', () => {
		const { db, issued, issuedCredit, input, summary } = setup();
		const id = issued();
		const noteId = issuedCredit(id);
		// The credit note took everything back; now it only takes the books back.
		const lines = [{ ...books, quantity: -200 }];
		expect(updateInvoice(db, noteId, input({ invoiceDate: '2026-03-05', lines }))).toEqual({
			ok: true
		});
		expect(summary(id)).toMatchObject({ paidAmount: 0, creditedTotal: -4358 });
		// € 814,96 − € 43,58 = € 771,38
		expect(openAmount(summary(id))).toBe(77_138);
		expect(invoiceState(summary(id), overdue)).toBe('late');
	});

	it('is nothing for an invoice of exactly zero, which counts as paid without a payment', () => {
		const { issued, summary } = setup();
		const id = issued({ lines: [one, { ...one, quantity: -100 }] });
		expect(summary(id)).toMatchObject({ total: 0, paidAmount: 0 });
		expect(invoiceState(summary(id), overdue)).toBe('paid');
	});
});

describe('credit notes', () => {
	it('start as the invoice with the quantities turned around', () => {
		const { issued, credit, get } = setup();
		const id = issued();
		const noteId = credit(id);
		const note = get(noteId);
		expect(note).toMatchObject({
			status: 'draft',
			number: null,
			invoiceDate: '2026-03-05',
			// What is taken back was supplied on the day the invoice says.
			deliveryDate: '2026-02-28',
			reference: 'PO-12',
			note: '',
			lines: [
				{ ...hours, quantity: -750 },
				{ ...books, quantity: -200 }
			]
		});
		expect(note.creditFor).toEqual({
			id,
			number: '2026-0001',
			invoiceDate: '2026-03-01',
			total: 81_496,
			vatScheme: 'standard',
			vat: [
				{ kind: 'high', base: 63_750 },
				{ kind: 'low', base: 3998 }
			]
		});
		expect(note.totals.total).toBe(-81_496);
		expect(get(id).creditedBy).toEqual({ id: noteId, number: null, total: null });
	});

	it.each([
		['the day after the invoice', '2026-03-02', '2026-03-02'],
		['the day of the invoice', '2026-03-01', '2026-03-01'],
		['a day before that of the invoice', '2026-02-20', '2026-03-01'],
		['the year after the invoice', '2027-01-04', '2027-01-04']
	])(
		'are dated today, or on the day of the invoice when that lies ahead: %s',
		(_name, today, date) => {
			const { issued, credit, get } = setup();
			const note = get(credit(issued(), today));
			expect(note.invoiceDate).toBe(date);
			expect(note.deliveryDate).toBe('2026-02-28');
		}
	);

	describe('started more than a year after the delivery', () => {
		// The invoice of 1 March 2026 says the delivery was on 28 February 2026. The credit
		// note is started on 10 March 2027, 375 days after that, and keeps that delivery date.
		const today = '2027-03-10';

		/**
		 * The form of a credit note that takes the hours back, as the browser posts it.
		 * It is read knowing the date of the invoice the note is for, unless told otherwise.
		 */
		function formOf(note: Invoice, deliveryDate: string, knowsInvoice = true) {
			const form = new FormData();
			form.append('clientId', String(note.clientId));
			form.append('invoiceDate', note.invoiceDate);
			form.append('deliveryDate', deliveryDate);
			form.append('reference', note.reference);
			form.append('note', note.note);
			form.append('description', 'Advies');
			form.append('quantity', '-7,5');
			form.append('unitPrice', '85,00');
			form.append('vat', 'high');
			return readInvoiceForm(
				form,
				['high', 'low'],
				nl,
				knowsInvoice ? note.creditFor?.invoiceDate : undefined
			);
		}

		it('can be issued as they are', () => {
			const { db, issued, credit, get } = setup();
			const noteId = credit(issued(), today);
			expect(get(noteId)).toMatchObject({ invoiceDate: today, deliveryDate: '2026-02-28' });
			expect(issueInvoice(db, noteId)).toEqual({ ok: true, number: '2027-0001' });
		});

		it('have a form that is fine with a delivery date closer by', () => {
			const { issued, credit, get } = setup();
			const note = get(credit(issued(), today));
			expect(formOf(note, '2026-03-09').errors.deliveryDate).toBeUndefined();
			expect(formOf(note, '2026-03-09').draft).toBeDefined();
		});

		// A credit note takes the delivery date of its invoice. The form lets that date
		// through, also when it lies more than 366 days before the date of the note: to
		// take back only part, the note has to be saved with the delivery date that is true.
		it('can be saved through the form with the delivery date they were given', () => {
			const { issued, credit, get } = setup();
			const note = get(credit(issued(), today));
			const read = formOf(note, note.deliveryDate);
			expect(read.errors.deliveryDate).toBeUndefined();
			expect(read.draft).toMatchObject({ invoiceDate: today, deliveryDate: '2026-02-28' });
		});

		it.each([
			['366 days before the invoice', '2025-02-28', true],
			['367 days before the invoice', '2025-02-27', false],
			['a slip of the keys', '1926-02-28', false],
			['366 days after the note', '2028-03-10', true],
			['367 days after the note', '2028-03-11', false]
		])('have a delivery date near the invoice or near the note: %s', (_name, date, allowed) => {
			const { issued, credit, get } = setup();
			const read = formOf(get(credit(issued(), today)), date);
			expect(read.errors.deliveryDate).toBe(
				allowed ? undefined : nl.invoices.invalid.deliveryFarOff
			);
			expect(Boolean(read.draft)).toBe(allowed);
		});

		it('are held to the date of the note alone by a form that knows no invoice', () => {
			const { issued, credit, get } = setup();
			const note = get(credit(issued(), today));
			const read = formOf(note, note.deliveryDate, false);
			expect(read.errors.deliveryDate).toBe(nl.invoices.invalid.deliveryFarOff);
			expect(read.draft).toBeUndefined();
		});
	});

	it('exist at most once per invoice', () => {
		const { db, issued, credit, input } = setup();
		const id = issued();
		const noteId = credit(id);
		expect(createCreditDraft(db, id, '2026-03-06')).toEqual({
			ok: false,
			reason: 'exists',
			id: noteId
		});
		issueInvoice(db, noteId);
		expect(createCreditDraft(db, id, '2026-03-06')).toEqual({
			ok: false,
			reason: 'exists',
			id: noteId
		});
		// The database itself holds on to this as well.
		expect(() => createDraft(db, input(), id)).toThrow(/UNIQUE/);
		expect(db.prepare('SELECT count(*) FROM invoice').pluck().get()).toBe(2);
	});

	it('can be started anew after the draft was deleted', () => {
		const { db, issued, credit, get } = setup();
		const id = issued();
		expect(deleteInvoice(db, credit(id)).ok).toBe(true);
		const noteId = credit(id);
		expect(issueInvoice(db, noteId)).toEqual({ ok: true, number: '2026-0002' });
		expect(get(id).creditedBy).toEqual({ id: noteId, number: '2026-0002', total: -81_496 });
	});

	it('are refused for a draft, an unknown invoice and a credit note', () => {
		const { db, draft, issued, credit } = setup();
		const notIssued = { ok: false, reason: 'not-issued' };
		expect(createCreditDraft(db, draft(), '2026-03-05')).toEqual(notIssued);
		expect(createCreditDraft(db, 999, '2026-03-05')).toEqual(notIssued);
		const noteId = credit(issued());
		expect(createCreditDraft(db, noteId, '2026-03-05')).toEqual(notIssued);
		issueInvoice(db, noteId);
		expect(createCreditDraft(db, noteId, '2026-03-05')).toEqual({
			ok: false,
			reason: 'is-credit-note'
		});
		expect(db.prepare('SELECT count(*) FROM invoice').pluck().get()).toBe(3);
	});

	it('are refused on a day in a year without tax rules', () => {
		const { db, issued, get } = setup();
		const id = issued({ invoiceDate: '2027-12-20' });
		expect(createCreditDraft(db, id, '2028-01-03')).toEqual({ ok: false, reason: 'year-unknown' });
		expect(get(id).creditedBy).toBeNull();
		expect(listInvoices(db).map((row) => row.id)).toEqual([id]);
	});

	it('get the next number of the series and lower what the client owes', () => {
		const { db, issued, credit, get, summary } = setup();
		const id = issued();
		issued();
		const noteId = credit(id);
		expect(summary(id).creditedTotal).toBe(0);
		expect(issueInvoice(db, noteId)).toEqual({ ok: true, number: '2026-0003' });
		expect(get(noteId).totals.total).toBe(-81_496);
		expect(summary(id)).toMatchObject({ creditedTotal: -81_496, isCreditNote: false });
		expect(summary(noteId)).toMatchObject({ total: -81_496, isCreditNote: true });
		expect(get(id).creditedBy).toEqual({ id: noteId, number: '2026-0003', total: -81_496 });
	});

	it('get their number in the year of their own date', () => {
		const { db, issued, credit, get } = setup();
		const id = issued({ invoiceDate: '2026-12-20' });
		const noteId = credit(id, '2027-01-04');
		expect(issueInvoice(db, noteId)).toEqual({ ok: true, number: '2027-0001' });
		expect(get(noteId).creditFor).toMatchObject({ number: '2026-0001', invoiceDate: '2026-12-20' });
		expect(nextNumber(db, 2026)).toBe('2026-0002');
	});

	it('can take back only part', () => {
		const { db, issued, credit, input, summary } = setup();
		const id = issued();
		const noteId = credit(id);
		updateInvoice(db, noteId, input({ lines: [{ ...books, quantity: -200 }] }));
		expect(issueInvoice(db, noteId).ok).toBe(true);
		// € 39,98 + € 3,60 = € 43,58
		expect(summary(id).creditedTotal).toBe(-4358);
	});

	it('cannot take back more than the invoice charged', () => {
		const { db, issued, credit, input, get } = setup();
		const noteId = credit(issued());
		// 8 hours instead of 7,5: € 680,00 + € 142,80 = € 822,80, plus € 43,58 = € 866,38
		const lines = [
			{ ...hours, quantity: -800 },
			{ ...books, quantity: -200 }
		];
		updateInvoice(db, noteId, input({ lines }));
		expect(issueInvoice(db, noteId)).toEqual({
			ok: false,
			reason: 'blocked',
			blockers: [{ kind: 'credit-too-large' }]
		});
		expect(get(noteId).status).toBe('draft');
	});

	it('must end below zero', () => {
		const { db, issued, credit, input } = setup();
		const noteId = credit(issued());
		updateInvoice(db, noteId, input({ lines: [books] }));
		expect(issueInvoice(db, noteId)).toEqual({
			ok: false,
			reason: 'blocked',
			blockers: [{ kind: 'credit-not-negative' }]
		});
	});

	it('can take back an invoice that came to exactly zero', () => {
		const { db, issued, credit, get, summary } = setup();
		// € 637,50 charged and € 637,50 taken off again
		const id = issued({ lines: [hours, { ...hours, description: 'Korting', quantity: -750 }] });
		expect(get(id).totals.total).toBe(0);
		const noteId = credit(id);
		expect(get(noteId).lines.map((line) => line.quantity)).toEqual([-750, 750]);
		expect(get(noteId).totals.total).toBe(0);
		expect(issueInvoice(db, noteId)).toEqual({ ok: true, number: '2026-0002' });
		expect(summary(noteId)).toMatchObject({ total: 0, isCreditNote: true });
	});

	it('cannot be dated before their invoice', () => {
		const { db, issued, credit, input, get } = setup();
		const noteId = credit(issued());
		const lines = get(noteId).lines;
		updateInvoice(db, noteId, input({ invoiceDate: '2026-02-28', lines }));
		expect(issueInvoice(db, noteId)).toEqual({
			ok: false,
			reason: 'blocked',
			blockers: [{ kind: 'credit-before-invoice' }]
		});
	});

	it('keep the VAT of their invoice when the business has joined the KOR since', () => {
		const { db, issued, credit, input, get } = setup();
		const noteId = credit(issued());
		const joined: Company = { ...company, name: 'Nieuwe Naam', vatScheme: 'kor' };
		saveCompany(db, joined);
		const note = get(noteId);
		expect(note.creditFor?.vatScheme).toBe('standard');
		// Your details of today, under the VAT scheme of the invoice.
		expect(note.seller).toEqual({ ...joined, vatScheme: 'standard' });
		expect(note.lines.map((line) => line.vat)).toEqual(['high', 'low']);
		expect(note.totals).toMatchObject({ vatTotal: -13_748, total: -81_496 });
		// Saving the draft again does not make it follow the KOR either.
		updateInvoice(db, noteId, input({ invoiceDate: '2026-03-05', lines: note.lines }));
		expect(issueInvoice(db, noteId).ok).toBe(true);
		const issuedNote = get(noteId);
		expect(issuedNote.seller).toEqual({ ...joined, vatScheme: 'standard' });
		expect(issuedNote.lines.map((line) => line.vat)).toEqual(['high', 'low']);
		expect(issuedNote.totals).toMatchObject({ vatTotal: -13_748, total: -81_496 });
	});

	it('keep leaving VAT out when the business has left the KOR since', () => {
		const { db, issued, credit, get } = setup();
		saveCompany(db, { ...company, vatScheme: 'kor' });
		const id = issued();
		saveCompany(db, company);
		const noteId = credit(id);
		const note = get(noteId);
		expect(note.creditFor).toMatchObject({
			vatScheme: 'kor',
			vat: [{ kind: 'none', base: 67_748 }]
		});
		expect(note.seller.vatScheme).toBe('kor');
		expect(note.lines.map((line) => line.vat)).toEqual(['none', 'none']);
		expect(issueInvoice(db, noteId).ok).toBe(true);
		expect(get(noteId).seller).toEqual({ ...company, vatScheme: 'kor' });
		expect(get(noteId).totals).toEqual({
			subtotal: -67_748,
			vat: [{ kind: 'none', percent: 0, rate: null, base: -67_748, amount: 0 }],
			vatTotal: 0,
			total: -67_748
		});
	});

	it('stay with the VAT scheme of their invoice when they are changed after issuing', () => {
		const { db, issued, issuedCredit, input, get } = setup();
		const noteId = issuedCredit(issued());
		saveCompany(db, { ...company, vatScheme: 'kor' });
		const lines = [{ ...hours, quantity: -750 }];
		expect(updateInvoice(db, noteId, input({ invoiceDate: '2026-03-05', lines }))).toEqual({
			ok: true
		});
		expect(get(noteId).seller.vatScheme).toBe('standard');
		expect(get(noteId).lines).toEqual(lines);
		// € 637,50 + € 133,88
		expect(get(noteId).totals).toMatchObject({ vatTotal: -13_388, total: -77_138 });
	});

	it('cannot end up addressed to another client than their invoice', () => {
		const { db, clientId, issued, credit, input, get } = setup();
		const noteId = credit(issued());
		const other = createClient(db, { ...client, name: 'Slagerij Bakker' });
		const changed = input({ clientId: other, lines: [{ ...books, quantity: -200 }] });
		expect(updateInvoice(db, noteId, changed)).toEqual({ ok: true });
		expect(get(noteId)).toMatchObject({ clientId, buyer: client, lines: changed.lines });
		expect(issueInvoice(db, noteId).ok).toBe(true);
		expect(get(noteId)).toMatchObject({ clientId, buyer: client });
		expect(listInvoices(db, { clientId: other })).toEqual([]);
	});
});

describe('credit notes when the VAT rates differ between years', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('are added up with the rates of the year of their invoice', () => {
		// Pretend the high rate goes from 21% to 25% on 1 January 2027.
		const real = taxRules.rulesFor;
		vi.spyOn(taxRules, 'rulesFor').mockImplementation((year) => {
			const rules = real(year);
			return year === 2027 ? { ...rules, vatRates: { ...rules.vatRates, high: 25 } } : rules;
		});
		const { db, issued, credit, input, get, summary } = setup();
		// € 637,50 at 21%: € 133,88 VAT, € 771,38 in all
		const id = issued({ invoiceDate: '2026-12-20', lines: [hours] });
		expect(get(id).totals.total).toBe(77_138);
		// The same in 2027 comes to 25% of € 637,50 = € 159,375 → € 159,38.
		expect(get(issued({ invoiceDate: '2027-01-04', lines: [hours] })).totals.vatTotal).toBe(15_938);

		const noteId = credit(id, '2027-01-04');
		const taken = [{ kind: 'high', percent: 21, rate: 21, base: -63_750, amount: -13_388 }];
		expect(get(noteId)).toMatchObject({ invoiceDate: '2027-01-04', status: 'draft' });
		expect(get(noteId).totals).toEqual({
			subtotal: -63_750,
			vat: taken,
			vatTotal: -13_388,
			total: -77_138
		});
		// At 25% it would take back more than was charged and could not be issued.
		expect(issueInvoice(db, noteId)).toEqual({ ok: true, number: '2027-0002' });
		expect(get(noteId).totals.vat).toEqual(taken);
		expect(summary(id).creditedTotal).toBe(-77_138);

		// Changing it after issuing adds it up with the rates of 2026 again.
		const lines = [{ ...hours, quantity: -100 }];
		expect(updateInvoice(db, noteId, input({ invoiceDate: '2027-02-01', lines }))).toEqual({
			ok: true
		});
		// 21% of € 85,00 = € 17,85
		expect(get(noteId).totals).toEqual({
			subtotal: -8500,
			vat: [{ kind: 'high', percent: 21, rate: 21, base: -8500, amount: -1785 }],
			vatTotal: -1785,
			total: -10_285
		});
	});
});

describe('listInvoices', () => {
	it('shows drafts first, then the newest invoice date first', () => {
		const { db, draft, issued } = setup();
		const march = issued({ invoiceDate: '2026-03-01' });
		const oldDraft = draft({ invoiceDate: '2026-01-01' });
		const may = issued({ invoiceDate: '2026-05-01' });
		const newDraft = draft({ invoiceDate: '2026-02-01' });
		const alsoMay = issued({ invoiceDate: '2026-05-01' });
		expect(listInvoices(db).map((row) => row.id)).toEqual([
			newDraft,
			oldDraft,
			alsoMay,
			may,
			march
		]);
	});

	it('keeps the name of an issued invoice and shows the current one on a draft', () => {
		const { db, clientId, draft, issued, summary } = setup();
		const sent = issued();
		const open = draft();
		updateClient(db, clientId, { ...client, name: 'Bakkerij De Vries' });
		expect(summary(sent).clientName).toBe('Bakkerij Jansen');
		expect(summary(open).clientName).toBe('Bakkerij De Vries');
	});

	it('can be limited to one client', () => {
		const { db, clientId, draft } = setup();
		const mine = draft();
		const other = createClient(db, { ...client, name: 'Slagerij Bakker' });
		const theirs = draft({ clientId: other });
		expect(listInvoices(db, { clientId }).map((row) => row.id)).toEqual([mine]);
		expect(listInvoices(db, { clientId: other }).map((row) => row.id)).toEqual([theirs]);
		expect(listInvoices(db)).toHaveLength(2);
		expect(listInvoices(db, { clientId: 999 })).toEqual([]);
	});

	it('works out the total of a draft from its lines', () => {
		const { db, draft, input, summary } = setup();
		const id = draft();
		expect(summary(id)).toMatchObject({ total: 81_496, dueDate: '2026-03-15', number: null });
		updateInvoice(db, id, input({ lines: [books] }));
		// € 39,98 + € 3,60
		expect(summary(id).total).toBe(4358);
	});

	it('says what an issued invoice is', () => {
		const { db, clientId, issued, summary } = setup();
		const id = issued();
		payInFull(db, id, '2026-03-10');
		expect(summary(id)).toEqual({
			id,
			status: 'issued',
			number: '2026-0001',
			clientId,
			clientName: 'Bakkerij Jansen',
			invoiceDate: '2026-03-01',
			dueDate: '2026-03-15',
			subtotal: 67_748,
			total: 81_496,
			paidAmount: 81_496,
			isCreditNote: false,
			creditedTotal: 0
		});
	});
});

describe('the kept PDFs', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('are kept for the revision the invoice has, and the first one stays', () => {
		const { db, issued, get } = setup();
		const id = issued();
		const { revision } = get(id);
		expect(storedPdf(db, id, revision)).toBeUndefined();
		storePdf(db, id, revision, Buffer.from('first'));
		storePdf(db, id, revision, Buffer.from('second'));
		expect(storedPdf(db, id, revision)).toEqual(Buffer.from('first'));
		expect(db.prepare('SELECT count(*) FROM invoice_pdf').pluck().get()).toBe(1);
	});

	it('are kept per invoice', () => {
		const { issued, keepPdf, pdf } = setup();
		const one = issued();
		const two = issued();
		keepPdf(one, 'one');
		expect(pdf(two, 2)).toBeUndefined();
		keepPdf(two, 'two');
		expect(pdf(one, 2)).toBe('one');
		expect(pdf(two, 2)).toBe('two');
	});

	it('are not kept for a draft, which can still be deleted', () => {
		const { db, draft, input } = setup();
		const id = draft();
		storePdf(db, id, 1, Buffer.from('concept'));
		updateInvoice(db, id, input({ reference: 'PO-13' }));
		storePdf(db, id, 2, Buffer.from('concept'));
		expect(storedPdf(db, id, 1)).toBeUndefined();
		expect(storedPdf(db, id, 2)).toBeUndefined();
		expect(db.prepare('SELECT count(*) FROM invoice_pdf').pluck().get()).toBe(0);
		expect(deleteInvoice(db, id).ok).toBe(true);
	});

	it('are not kept for another revision than the invoice has by now', () => {
		const { db, issued, input, get, pdf } = setup();
		const id = issued();
		updateInvoice(db, id, input({ reference: 'PO-13' }));
		expect(get(id).revision).toBe(3);
		// Drawn for the invoice as it was before the change, and brought in too late.
		storePdf(db, id, 2, Buffer.from('late'));
		storePdf(db, id, 1, Buffer.from('draft'));
		storePdf(db, id, 4, Buffer.from('ahead'));
		expect(db.prepare('SELECT count(*) FROM invoice_pdf').pluck().get()).toBe(0);
		expect(earlierPdfs(db, id)).toEqual([]);
		storePdf(db, id, 3, Buffer.from('now'));
		expect(pdf(id, 3)).toBe('now');
	});

	it('are not kept for an invoice that does not exist', () => {
		const { db } = setup();
		storePdf(db, 999, 1, Buffer.from('x'));
		expect(storedPdf(db, 999, 1)).toBeUndefined();
		expect(db.prepare('SELECT count(*) FROM invoice_pdf').pluck().get()).toBe(0);
		expect(earlierPdfs(db, 999)).toEqual([]);
	});

	it('stay when the invoice is changed, under the revision they were drawn for', () => {
		const { db, issued, input, get, keepPdf, pdf } = setup();
		const id = issued();
		const first = keepPdf(id, 'first');
		expect(earlierPdfs(db, id)).toEqual([]);
		expect(updateInvoice(db, id, input({ lines: [books] }))).toEqual({ ok: true });
		const second = get(id).revision;
		expect([first, second]).toEqual([2, 3]);
		expect(pdf(id, first)).toBe('first');
		// The invoice as it is now has no PDF until one is drawn.
		expect(pdf(id, second)).toBeUndefined();
		expect(earlierPdfs(db, id)).toEqual([{ revision: first, createdAt: expect.any(String) }]);

		keepPdf(id, 'second');
		expect(pdf(id, second)).toBe('second');
		expect(pdf(id, first)).toBe('first');
		// The PDF of the invoice as it is now is not an earlier one.
		expect(earlierPdfs(db, id).map(({ revision }) => revision)).toEqual([first]);
	});

	it('are listed with the latest first, without the revisions that were never drawn', () => {
		const { db, issued, input, keepPdf, pdf } = setup();
		const id = issued();
		keepPdf(id, 'two');
		updateInvoice(db, id, input({ reference: 'three' }));
		updateInvoice(db, id, input({ reference: 'four' }));
		keepPdf(id, 'four');
		updateInvoice(db, id, input({ reference: 'five' }));
		keepPdf(id, 'five');
		expect(earlierPdfs(db, id).map(({ revision }) => revision)).toEqual([4, 2]);
		expect([2, 3, 4, 5].map((revision) => pdf(id, revision))).toEqual([
			'two',
			undefined,
			'four',
			'five'
		]);
	});

	it('say when they were made, not when the invoice was changed', () => {
		const { db, issued, input, keepPdf } = setup();
		const id = issued();
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-03-02T09:00:00.000Z'));
		keepPdf(id);
		vi.setSystemTime(new Date('2026-03-09T08:00:00.000Z'));
		updateInvoice(db, id, input({ reference: 'PO-13' }));
		expect(earlierPdfs(db, id)).toEqual([{ revision: 2, createdAt: '2026-03-02T09:00:00.000Z' }]);
	});

	it('list nothing earlier for a draft or an invoice that was never changed', () => {
		const { db, draft, issued, keepPdf } = setup();
		const id = issued();
		keepPdf(id);
		expect(earlierPdfs(db, id)).toEqual([]);
		expect(earlierPdfs(db, draft())).toEqual([]);
	});

	it('of one invoice are not listed with another', () => {
		const { db, issued, input, keepPdf } = setup();
		const id = issued();
		const other = issued();
		keepPdf(id);
		keepPdf(other);
		updateInvoice(db, id, input({ reference: 'PO-13' }));
		expect(earlierPdfs(db, id).map(({ revision }) => revision)).toEqual([2]);
		expect(earlierPdfs(db, other)).toEqual([]);
	});

	it('stay when the invoice is paid or gets a credit note', () => {
		const { db, issued, issuedCredit, keepPdf, pdf } = setup();
		const id = issued();
		const revision = keepPdf(id, 'first');
		payInFull(db, id, '2026-03-10');
		undoPayments(db, id);
		issuedCredit(id);
		expect(pdf(id, revision)).toBe('first');
		expect(earlierPdfs(db, id)).toEqual([]);
	});

	const kept = /The PDF of an issued invoice is kept\./;
	const asItIs = /The PDF of an issued invoice is kept as it is\./;
	const ofNow = /A PDF is kept of an issued invoice as it is now\./;
	const either = (one: RegExp, other: RegExp) => new RegExp(`${one.source}|${other.source}`);

	it.each([
		['a draft', (s: ReturnType<typeof setup>) => ({ id: s.draft(), revision: 1 })],
		['an invoice that does not exist', () => ({ id: 999, revision: 1 })],
		[
			'an earlier revision of an issued invoice',
			(s: ReturnType<typeof setup>) => ({ id: s.issued(), revision: 1 })
		],
		[
			'a revision the invoice does not have yet',
			(s: ReturnType<typeof setup>) => ({ id: s.issued(), revision: 3 })
		]
	])('cannot be put in the database for %s', (_name, make) => {
		const s = setup();
		const { id, revision } = make(s);
		expect(() =>
			s.db
				.prepare(
					`INSERT INTO invoice_pdf (invoice_id, revision, pdf, created_at)
					 VALUES (?, ?, x'00', 'x')`
				)
				.run(id, revision)
		).toThrow(ofNow);
		expect(s.db.prepare('SELECT count(*) FROM invoice_pdf').pluck().get()).toBe(0);
	});

	it('leave a draft free to be deleted, whatever was tried', () => {
		const { db, draft } = setup();
		const id = draft();
		expect(() =>
			db
				.prepare(
					`INSERT INTO invoice_pdf (invoice_id, revision, pdf, created_at)
					 VALUES (?, 1, x'00', 'x')`
				)
				.run(id)
		).toThrow(ofNow);
		expect(deleteInvoice(db, id).ok).toBe(true);
	});
	const tampering: [string, RegExp][] = [
		['DELETE FROM invoice_pdf WHERE invoice_id = @id AND revision = @revision', kept],
		['DELETE FROM invoice_pdf', kept],
		["UPDATE invoice_pdf SET pdf = x'00' WHERE invoice_id = @id", asItIs],
		['UPDATE invoice_pdf SET revision = revision + 10 WHERE invoice_id = @id', asItIs],
		["UPDATE invoice_pdf SET created_at = 'x' WHERE invoice_id = @id", asItIs],
		['UPDATE invoice_pdf SET invoice_id = @other WHERE invoice_id = @id', asItIs],
		// REPLACE removes the row that is in the way, which counts as deleting it.
		[
			`INSERT OR REPLACE INTO invoice_pdf (invoice_id, revision, pdf, created_at)
			 VALUES (@id, @revision, x'00', 'x')`,
			// The earlier revision is no longer how the invoice is; the present one is kept.
			either(ofNow, kept)
		],
		[
			`INSERT INTO invoice_pdf (invoice_id, revision, pdf, created_at)
			 VALUES (@id, @revision, x'00', 'x')`,
			either(ofNow, /UNIQUE constraint failed/)
		]
	];

	it.each(tampering)('cannot be changed or removed in the database: %s', (sql, message) => {
		const { db, issued, input, keepPdf } = setup();
		const id = issued();
		const other = issued();
		// Both a PDF of the invoice as it is now and one of an earlier revision.
		keepPdf(id, 'first');
		updateInvoice(db, id, input({ reference: 'PO-13' }));
		keepPdf(id, 'second');
		const before = stored(db, id);
		expect(before.pdf).toHaveLength(2);
		for (const revision of [2, 3]) {
			expect(() => db.prepare(sql).run({ id, other, revision })).toThrow(message);
		}
		expect(stored(db, id)).toEqual(before);
	});
});

describe('turnoverOfYear', () => {
	it('adds the issued invoices of the year and takes credit notes off', () => {
		const { db, draft, issued, credit, input } = setup();
		const sale = (invoiceDate: string, unitPrice: number) =>
			issued({
				invoiceDate,
				lines: [{ description: 'x', quantity: 100, unitPrice, vat: 'zero' }]
			});
		expect(turnoverOfYear(db, 2026)).toBe(0);
		const first = sale('2026-01-01', 10_000);
		sale('2026-12-31', 2000);
		sale('2027-01-01', 500_000);
		// Drafts do not count, whatever is on them.
		draft({ invoiceDate: '2026-06-01' });
		const noteId = credit(first);
		expect(turnoverOfYear(db, 2026)).toBe(12_000);
		updateInvoice(
			db,
			noteId,
			input({
				invoiceDate: '2026-03-05',
				lines: [{ description: 'x', quantity: -100, unitPrice: 3000, vat: 'zero' }]
			})
		);
		expect(turnoverOfYear(db, 2026)).toBe(12_000);
		issueInvoice(db, noteId);
		// € 100,00 + € 20,00 − € 30,00
		expect(turnoverOfYear(db, 2026)).toBe(9000);
		expect(turnoverOfYear(db, 2027)).toBe(500_000);
	});

	it('leaves the VAT out', () => {
		const { db, issued } = setup();
		issued();
		// € 637,50 + € 39,98, without the € 137,48 VAT
		expect(turnoverOfYear(db, 2026)).toBe(67_748);
	});

	it('follows a change to an issued invoice', () => {
		const { db, issued, input } = setup();
		const id = issued();
		expect(updateInvoice(db, id, input({ lines: [books] }))).toEqual({ ok: true });
		expect(turnoverOfYear(db, 2026)).toBe(3998);
	});

	it('counts a credit note in the year of its own date', () => {
		const { db, issued, issuedCredit } = setup();
		const id = issued({ invoiceDate: '2026-12-20' });
		issuedCredit(id, '2027-01-04');
		expect(turnoverOfYear(db, 2026)).toBe(67_748);
		expect(turnoverOfYear(db, 2027)).toBe(-67_748);
	});
});

describe('the small-business scheme (KOR)', () => {
	it('puts no VAT on an invoice, also for lines saved with VAT', () => {
		const { db, draft, get } = setup();
		saveCompany(db, { ...company, vatScheme: 'kor' });
		const id = draft();
		expect(get(id).lines.map((line) => line.vat)).toEqual(['none', 'none']);
		expect(get(id).totals).toMatchObject({ vatTotal: 0, total: 67_748 });
		expect(issueInvoice(db, id).ok).toBe(true);
		// € 637,50 + € 39,98 = € 677,48
		expect(get(id).totals).toEqual({
			subtotal: 67_748,
			vat: [{ kind: 'none', percent: 0, rate: null, base: 67_748, amount: 0 }],
			vatTotal: 0,
			total: 67_748
		});
		expect(get(id).lines.map((line) => line.vat)).toEqual(['none', 'none']);
	});

	it('does not ask a business without a VAT id for one', () => {
		const { db, draft, get } = setup();
		saveCompany(db, { ...company, vatScheme: 'kor', vatId: '' });
		const id = draft();
		expect(issueInvoice(db, id)).toEqual({ ok: true, number: '2026-0001' });
		expect(get(id).seller).toEqual({ ...company, vatScheme: 'kor', vatId: '' });
	});
});

describe('removing from an old screen', () => {
	it('is refused when a payment was recorded since', () => {
		const { db, issued } = setup();
		const id = issued();
		addPayment(db, id, { paidOn: '2026-03-10', amount: 100 });
		expect(deleteInvoice(db, id, { seen: '' })).toEqual({ ok: false, reason: 'changed-meanwhile' });
		expect(getInvoice(db, id)).not.toBeNull();
	});
});

describe('copying an invoice', () => {
	function withInvoice(extra: Partial<DraftInput> = {}) {
		const db = openDatabase(':memory:');
		saveCompany(db, company);
		const clientId = createClient(db, client);
		const id = createDraft(db, {
			clientId,
			invoiceDate: '2026-03-02',
			deliveryDate: '2026-02-27',
			reference: 'Order 7',
			note: 'Dank u wel',
			lines: [hours, books],
			...extra
		});
		return { db, id, clientId };
	}

	it('gives a new draft of today with the same client and lines', () => {
		const { db, id, clientId } = withInvoice();
		issueInvoice(db, id);
		payInFull(db, id, '2026-03-20');
		const result = copyInvoice(db, id, '2026-12-23');
		if (!result.ok) throw new Error(result.reason);
		expect(result.id).not.toBe(id);
		expect(getInvoice(db, result.id)).toMatchObject({
			status: 'draft',
			number: null,
			clientId,
			invoiceDate: '2026-12-23',
			deliveryDate: '2026-12-23',
			dueDate: '2027-01-06',
			reference: '',
			note: '',
			payments: [],
			lines: [hours, books],
			totals
		});
		// The invoice it was copied from stays as it was.
		expect(getInvoice(db, id)).toMatchObject({
			status: 'issued',
			payments: [{ paidOn: '2026-03-20' }]
		});
	});

	it('fits the lines to the VAT scheme of now', () => {
		const { db, id } = withInvoice();
		issueInvoice(db, id);
		saveCompany(db, { ...company, vatScheme: 'kor' });
		const result = copyInvoice(db, id, '2026-12-23');
		if (!result.ok) throw new Error(result.reason);
		// Stored without VAT, so it stays so: going back to VAT starts them at the usual rate.
		saveCompany(db, company);
		expect(getInvoice(db, result.id)!.lines.map((line) => line.vat)).toEqual(['high', 'high']);
		saveCompany(db, { ...company, vatScheme: 'kor' });
		expect(getInvoice(db, result.id)!.totals).toMatchObject({ vatTotal: 0, total: 67_748 });
	});

	it('copies a draft too', () => {
		const { db, id } = withInvoice();
		expect(copyInvoice(db, id, '2026-12-23')).toMatchObject({ ok: true });
		expect(listInvoices(db)).toHaveLength(2);
	});

	it('does not copy a credit note, nor in a year without VAT rates', () => {
		const { db, id } = withInvoice();
		issueInvoice(db, id);
		const credit = createCreditDraft(db, id, '2026-04-01');
		if (!credit.ok) throw new Error(credit.reason);
		expect(copyInvoice(db, credit.id, '2026-12-23')).toEqual({
			ok: false,
			reason: 'is-credit-note'
		});
		expect(copyInvoice(db, id, '2031-01-01')).toEqual({ ok: false, reason: 'year-unknown' });
		expect(copyInvoice(db, 999, '2026-12-23')).toEqual({ ok: false, reason: 'not-found' });
		expect(listInvoices(db)).toHaveLength(2);
	});
});
