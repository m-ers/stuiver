import type Database from 'better-sqlite3';
import { beforeEach, describe, expect, it } from 'vitest';
import { bytes, camt, OWN, type Entry } from '../bank/samples.ts';
import { openAmount } from '../invoice.ts';
import { readStatement } from '../bank/read.ts';
import { vatOf, type CostDetails } from '../cost.ts';
import {
	bankIbans,
	candidates,
	currentIban,
	decide,
	decideNewCost,
	getBankLine,
	importStatements,
	listBankLines,
	listImports,
	removeImport,
	setOpening,
	statementBalance,
	suggest,
	suggestedOpening,
	undo
} from './bank.ts';
import { createClient } from './clients.ts';
import { saveCompany } from './company.ts';
import { createCost, deleteCost, getCost, listCosts, updateCost } from './costs.ts';
import { openDatabase } from './db.ts';
import { createDraft, deleteInvoice, getInvoice, issueInvoice, standingOf } from './invoices.ts';
import { readBalances, readBookings } from './ledger.ts';
import { addPayment, removePayment } from './payments.ts';

let db: Database.Database;
beforeEach(() => {
	db = openDatabase(':memory:');
});

const read = (entries: Entry[], iban?: string) => ({
	name: 'a.xml',
	statement: readStatement(bytes(camt(entries, { iban })))
});
const load = (...entries: Entry[]) => importStatements(db, [read(entries)]);
const lines = () => listBankLines(db).reverse();
const balanceOf = (id: string, to = '9999-12-31') =>
	readBalances(db, { from: '1000-01-01', to }).find((one) => one.id === id)!.closing;

const coffee: Entry = { amount: '2.50', way: 'DBIT', name: 'Cafe', ref: 'R1' };

describe('reading in', () => {
	it('does not take the same movement twice, also from an overlapping period', () => {
		expect(load(coffee)).toMatchObject({ ok: true, added: 1, known: 0 });
		expect(load(coffee)).toMatchObject({ added: 0, known: 1 });
		expect(load(coffee, { ...coffee, ref: 'R2' })).toMatchObject({ added: 1, known: 1 });
		expect(lines()).toHaveLength(2);
		expect(listImports(db)).toHaveLength(2);
	});

	it('keeps two equal payments of one day apart, with and without a number of the bank', () => {
		const plain = { ...coffee, ref: '' };
		expect(load(plain, plain)).toMatchObject({ added: 2 });
		expect(load(plain, plain)).toMatchObject({ added: 0, known: 2 });
		expect(load(plain, plain, plain)).toMatchObject({ added: 1, known: 2 });
	});

	it('knows a movement again when only its description is worded differently', () => {
		const paid = { ...coffee, ref: '', text: 'Naam: Cafe' };
		load(paid);
		expect(load({ ...paid, text: 'Name: Cafe' })).toMatchObject({ added: 0, known: 1 });
		expect(load(paid, { ...paid, text: 'Another' })).toMatchObject({ added: 1, known: 1 });
	});

	it('knows a movement again in another kind of file', () => {
		load(coffee);
		const csv = `"Datum","Naam / Omschrijving","Rekening","Tegenrekening","Code","Af Bij","Bedrag (EUR)","MutatieSoort","Mededelingen"
"20260402","CAFE","${OWN}","","BA","Af","2,50","Betaalautomaat","Pas 1"
"20260402","CAFE","${OWN}","","BA","Af","2,50","Betaalautomaat","Pas 1"`;
		const result = importStatements(db, [{ name: 'a.csv', statement: readStatement(bytes(csv)) }]);
		expect(result).toMatchObject({ added: 1, known: 1 });
		// And the CAMT file again adds nothing.
		expect(load(coffee)).toMatchObject({ added: 0, known: 1 });
	});

	it('keeps one account: that of the business', () => {
		const other = 'NL02RABO0123456789';
		expect(importStatements(db, [read([coffee]), read([coffee], other)])).toEqual({
			ok: false,
			reason: 'several-accounts'
		});
		saveCompany(db, { ...company, iban: OWN });
		expect(importStatements(db, [read([coffee]), read([coffee], other)])).toMatchObject({
			added: 1,
			otherAccount: 1,
			iban: OWN
		});
		expect(importStatements(db, [read([coffee], other)])).toEqual({
			ok: false,
			reason: 'other-account'
		});
	});

	it('removes a file only while nothing of it is booked', () => {
		load(coffee);
		const [line] = lines();
		decide(db, line!.id, { kind: 'private' });
		const [file] = listImports(db);
		expect(removeImport(db, file!.id)).toBe(false);
		undo(db, line!.id, getBankLine(db, line!.id)!.decidedAt!);
		expect(removeImport(db, file!.id)).toBe(true);
		expect(lines()).toEqual([]);
	});

	it('keeps what an overlapping file also holds', () => {
		const [a, b, c] = ['A', 'B', 'C'].map((ref) => ({ ...coffee, ref }));
		load(a!, b!);
		load(b!, c!);
		const [second, first] = listImports(db);
		expect([first!.lines, second!.lines]).toEqual([2, 2]);
		// A booked line that both hold does not keep either file.
		decide(db, lines()[1]!.id, { kind: 'private' });
		expect(listImports(db).map((file) => file.booked)).toEqual([0, 0]);
		expect(removeImport(db, first!.id)).toBe(true);
		expect(lines().map((line) => line.kind)).toEqual(['private', null]);
		// Now only the second file holds it.
		expect(removeImport(db, second!.id)).toBe(false);
	});

	it('keeps a file that added nothing but holds less, and lists the same file once', () => {
		const [a, b] = ['A', 'B'].map((ref) => ({ ...coffee, ref }));
		load(a!, b!);
		load(a!, b!);
		expect(listImports(db)).toHaveLength(1);
		load(b!);
		expect(listImports(db)).toHaveLength(2);
		expect(removeImport(db, listImports(db)[1]!.id)).toBe(true);
		expect(lines()).toHaveLength(1);
	});
});

const company = {
	name: 'Studio',
	address: 'Straat 1',
	postcode: '1234 AB',
	city: 'Utrecht',
	kvk: '12345678',
	vatScheme: 'standard' as const,
	vatId: 'NL001234567B01',
	iban: OWN,
	accountHolder: 'S',
	paymentTermDays: 14,
	email: '',
	phone: '',
	vatPeriod: 'quarter' as const
};

/** An issued invoice of € 100,00 and € 21,00 VAT. */
function issued(): number {
	saveCompany(db, company);
	const clientId = createClient(db, {
		name: 'Bakkerij Jansen',
		contact: '',
		email: '',
		address: 'Straat 2',
		postcode: '1234 AB',
		city: 'Utrecht',
		kvk: '',
		vatId: '',
		paymentTermDays: null
	});
	const id = createDraft(db, {
		clientId,
		invoiceDate: '2026-03-20',
		deliveryDate: '2026-03-20',
		reference: '',
		note: '',
		lines: [{ description: 'Werk', quantity: 100, unitPrice: 10_000, vat: 'high' }]
	});
	expect(issueInvoice(db, id)).toMatchObject({ ok: true });
	return id;
}

const income: Entry = { amount: '121.00', way: 'CRDT', name: 'Jansen', text: '2026-0001' };
const spent: Entry = { amount: '12.10', way: 'DBIT', name: 'KPN' };

const phone = (date = '2026-03-30'): CostDetails => ({
	date,
	supplier: 'KPN',
	description: '',
	category: 'phone',
	total: 1210,
	paidWith: 'business',
	...vatOf({ date, total: 1210, vat: 'high', typedVat: 0, category: 'phone' }, 'standard')
});

const only = () => lines()[0]!;
const back = () => undo(db, only().id, only().decidedAt!);

describe('saying what a movement is', () => {
	it('books nothing until then', () => {
		load(income);
		expect(readBookings(db)).toEqual([]);
	});

	it('records a payment of an invoice, and takes it back', () => {
		const id = issued();
		load(income);
		expect(suggest(only(), candidates(db)).invoices[0]).toMatchObject({
			invoiceId: id,
			paymentId: null,
			reasons: ['number', 'amount', 'name']
		});
		expect(decide(db, only().id, { kind: 'invoice', invoiceId: id })).toEqual({ ok: true });
		expect(decide(db, only().id, { kind: 'invoice', invoiceId: id })).toMatchObject({ ok: false });
		expect(getInvoice(db, id)!.payments).toMatchObject([{ amount: 12_100, paidOn: '2026-04-02' }]);
		expect(balanceOf('bank')).toBe(12_100);
		expect(back()).toBe(true);
		expect(getInvoice(db, id)!.payments).toEqual([]);
		expect(only().kind).toBeNull();
	});

	it('ties a payment that was entered by hand, and leaves it there when undone', () => {
		const id = issued();
		addPayment(db, id, { paidOn: '2026-04-01', amount: 12_100 });
		load(income);
		const [match] = suggest(only(), candidates(db)).invoices;
		expect(match!.paymentId).not.toBeNull();
		decide(db, only().id, { kind: 'recorded', paymentId: match!.paymentId! });
		expect(balanceOf('bank')).toBe(12_100);
		back();
		expect(getInvoice(db, id)!.payments).toHaveLength(1);
	});

	it('books a tied payment on the day of the bank, not behind the opening balance', () => {
		const id = issued();
		// Entered by hand a day before the bank shows it.
		addPayment(db, id, { paidOn: '2026-04-01', amount: 12_100 });
		load(income);
		setOpening(db, { date: '2026-04-01', amount: 100_000 });
		const [match] = suggest(only(), candidates(db)).invoices;
		decide(db, only().id, { kind: 'recorded', paymentId: match!.paymentId! });
		expect(balanceOf('bank', '2026-04-01')).toBe(100_000);
		expect(balanceOf('bank')).toBe(112_100);
		expect(balanceOf('receivable')).toBe(0);
		// The payment itself keeps the date it was given.
		expect(getInvoice(db, id)!.payments[0]!.paidOn).toBe('2026-04-01');
	});

	it('records money back to a client, no more than is owed', () => {
		const id = issued();
		load({ ...spent, name: 'Jansen', amount: '10.00' });
		expect(decide(db, only().id, { kind: 'invoice', invoiceId: id })).toEqual({
			ok: false,
			reason: 'more-than-owed'
		});
		addPayment(db, id, { paidOn: '2026-04-01', amount: 13_100 });
		expect(decide(db, only().id, { kind: 'invoice', invoiceId: id })).toEqual({ ok: true });
		expect(balanceOf('bank')).toBe(12_100);
		expect(balanceOf('receivable')).toBe(0);
	});

	it('opens the line again when the payment or the invoice is removed elsewhere', () => {
		const id = issued();
		load(income);
		decide(db, only().id, { kind: 'invoice', invoiceId: id });
		removePayment(db, id, only().payments[0]!.paymentId);
		expect(only()).toMatchObject({ kind: null, payments: [], decidedAt: null });
		decide(db, only().id, { kind: 'invoice', invoiceId: id });
		expect(deleteInvoice(db, id)).toEqual({ ok: true });
		expect(only().kind).toBeNull();
	});

	it('books a cost that was entered before once, and the bank on the day of the bank', () => {
		const costId = createCost(db, phone(), null);
		load(spent);
		// Until it is tied, the cost itself is taken as paid on its day.
		expect(balanceOf('bank', '2026-03-31')).toBe(-1210);
		expect(decide(db, only().id, { kind: 'cost', costId })).toEqual({ ok: true });
		expect(balanceOf('bank', '2026-03-31')).toBe(0);
		expect(balanceOf('payable', '2026-03-31')).toBe(-1210);
		expect(balanceOf('bank')).toBe(-1210);
		expect(balanceOf('payable')).toBe(0);
		expect(balanceOf('expense-phone')).toBe(1000);
		back();
		expect(getCost(db, costId)).toBeDefined();
		expect(balanceOf('bank')).toBe(-1210);
	});

	it('enters a new cost with exactly the amount of the bank, and removes it again', () => {
		load(spent);
		expect(decideNewCost(db, only().id, { ...phone(), total: 999 }, null)).toMatchObject({
			ok: false
		});
		expect(decideNewCost(db, only().id, phone('2026-04-02'), null)).toEqual({ ok: true });
		expect(listCosts(db)).toHaveLength(1);
		expect(balanceOf('bank')).toBe(-1210);
		back();
		expect(listCosts(db)).toEqual([]);
		expect(readBookings(db)).toEqual([]);
	});

	it('opens the line again when its cost is removed, or changed so it no longer fits', () => {
		const costId = createCost(db, phone(), null);
		load(spent);
		const tie = () => decide(db, only().id, { kind: 'cost', costId });
		tie();
		updateCost(db, costId, { ...phone(), description: 'April' }, 'keep');
		expect(only().kind).toBe('cost');
		updateCost(db, costId, { ...phone(), total: 2420 }, 'keep');
		expect(only().kind).toBeNull();
		updateCost(db, costId, phone(), 'keep');
		tie();
		updateCost(db, costId, { ...phone(), paidWith: 'private' }, 'keep');
		expect(only().kind).toBeNull();
		expect(tie()).toMatchObject({ ok: false });
		updateCost(db, costId, phone(), 'keep');
		tie();
		deleteCost(db, costId);
		expect(only().kind).toBeNull();
	});

	it('books VAT and private money, and nothing for what is ignored', () => {
		load(
			{ ref: '1', amount: '100.00', way: 'DBIT' },
			{ ref: '2', amount: '30.00', way: 'CRDT' },
			{ ref: '3', amount: '7.00', way: 'CRDT' }
		);
		const [vat, deposit, ignored] = lines();
		decide(db, vat!.id, { kind: 'vat' });
		decide(db, deposit!.id, { kind: 'private' });
		decide(db, ignored!.id, { kind: 'ignore' });
		expect(balanceOf('vat-settled')).toBe(10_000);
		expect(balanceOf('private')).toBe(-3000);
		expect(balanceOf('bank')).toBe(-7000);
	});

	it('refuses to undo what an old screen shows', () => {
		load(spent);
		decide(db, only().id, { kind: 'private' });
		expect(undo(db, only().id, '2000-01-01T00:00:00.000Z')).toBe(false);
		expect(only().kind).toBe('private');
	});
});

describe('the opening balance', () => {
	it('makes the bank of the books equal to the bank, without counting anything twice', () => {
		expect(suggestedOpening(db)).toBeNull();
		load(spent);
		expect(suggestedOpening(db)).toEqual({ date: '2026-04-01', amount: 100_000 });
		// A cost from before that day is part of the balance already.
		createCost(db, phone(), null);
		setOpening(db, { date: '2026-04-01', amount: 100_000 });
		expect(balanceOf('bank', '2026-04-01')).toBe(100_000);
		expect(balanceOf('opening')).toBe(-101_210);
		decide(db, only().id, { kind: 'private' });
		expect(balanceOf('bank')).toBe(98_790);
		setOpening(db, null);
		expect(balanceOf('opening')).toBe(0);
	});
});

/** Two invoices of € 1.210,00 of one client. */
function twoIssued(): [number, number] {
	const first = issued();
	const { clientId } = getInvoice(db, first)!;
	const second = createDraft(db, {
		clientId,
		invoiceDate: '2026-03-25',
		deliveryDate: '2026-03-25',
		reference: '',
		note: '',
		lines: [{ description: 'Meer werk', quantity: 100, unitPrice: 100_000, vat: 'high' }]
	});
	issueInvoice(db, second);
	const third = createDraft(db, {
		clientId,
		invoiceDate: '2026-03-26',
		deliveryDate: '2026-03-26',
		reference: '',
		note: '',
		lines: [{ description: 'Nog werk', quantity: 100, unitPrice: 100_000, vat: 'high' }]
	});
	issueInvoice(db, third);
	return [second, third];
}

const transfer: Entry = { amount: '2420.00', way: 'CRDT', name: 'Bakkerij Jansen' };
const open = (id: number) => openAmount(standingOf(getInvoice(db, id)!));
const paid = (id: number) => getInvoice(db, id)!.payments.map((payment) => payment.amount);

describe('one transfer for several invoices', () => {
	const both = (a: number, b: number) => ({
		kind: 'split' as const,
		parts: [
			{ invoiceId: a, amount: 121_000 },
			{ invoiceId: b, amount: 121_000 }
		]
	});

	it('suggests the invoices that add up, books them and takes all of it back', () => {
		const [a, b] = twoIssued();
		load(transfer);
		const { combination } = suggest(only(), candidates(db));
		expect(combination!.map((one) => [one.invoiceId, one.amount])).toEqual([
			[a, 121_000],
			[b, 121_000]
		]);
		expect(decide(db, only().id, both(a, b))).toEqual({ ok: true });
		expect([paid(a), paid(b)]).toEqual([[121_000], [121_000]]);
		expect(only().payments).toMatchObject([{ made: true }, { made: true }]);
		expect(balanceOf('bank')).toBe(242_000);
		expect(back()).toBe(true);
		expect([paid(a), paid(b)]).toEqual([[], []]);
		expect(only()).toMatchObject({ kind: null, payments: [] });
		expect(balanceOf('bank')).toBe(0);
	});

	it('prefers the invoices the description names', () => {
		const [, b] = twoIssued();
		load({ ...transfer, amount: '1331.00', name: 'Holding', text: '2026-0001 en 2026-0003' });
		const { combination } = suggest(only(), candidates(db));
		expect(combination!.map((one) => one.number)).toEqual(['2026-0001', '2026-0003']);
		expect(combination![1]!.invoiceId).toBe(b);
	});

	it('books no more than is open without a yes to exactly that', () => {
		const [a] = twoIssued();
		load(transfer);
		const choice = { kind: 'invoice' as const, invoiceId: a };
		const asked = decide(db, only().id, choice);
		expect(asked).toEqual({
			ok: false,
			reason: 'more-than-open',
			over: [{ number: '2026-0002', open: 121_000, amount: 242_000 }],
			confirm: `${a}:121000`
		});
		expect(paid(a)).toEqual([]);
		expect(only().kind).toBeNull();
		// Something was paid meanwhile: the earlier yes no longer counts.
		addPayment(db, a, { paidOn: '2026-04-01', amount: 1000 });
		expect(decide(db, only().id, { ...choice, over: `${a}:121000` })).toMatchObject({
			confirm: `${a}:122000`
		});
		expect(decide(db, only().id, { ...choice, over: `${a}:122000` })).toEqual({ ok: true });
		expect(paid(a)).toEqual([1000, 242_000]);
	});

	it('refuses parts that do not add up, and books nothing when one part cannot be', () => {
		const [a, b] = twoIssued();
		load(transfer);
		expect(
			decide(db, only().id, { kind: 'split', parts: [{ invoiceId: a, amount: 121_000 }] })
		).toEqual({ ok: false, reason: 'does-not-add-up' });
		expect(decide(db, only().id, both(a, a))).toMatchObject({ reason: 'not-possible' });
		expect(decide(db, only().id, both(a, 999))).toMatchObject({ reason: 'not-possible' });
		expect([paid(a), paid(b)]).toEqual([[], []]);
	});

	it('books nothing when paying back more than is owed to one of them', () => {
		const [a, b] = twoIssued();
		addPayment(db, a, { paidOn: '2026-04-01', amount: 171_000 });
		load({ ...spent, amount: '600.00' });
		const parts = [
			{ invoiceId: a, amount: -50_000 },
			{ invoiceId: b, amount: -10_000 }
		];
		expect(decide(db, only().id, { kind: 'split', parts })).toMatchObject({
			reason: 'more-than-owed'
		});
		expect(paid(a)).toEqual([171_000]);
		expect(only().kind).toBeNull();
	});

	it('ties payments entered by hand together with a new one, and keeps them when undone', () => {
		const [a, b] = twoIssued();
		addPayment(db, a, { paidOn: '2026-04-01', amount: 121_000 });
		load(transfer);
		const found = suggest(only(), candidates(db));
		const byHand = found.combination!.find((one) => one.paymentId !== null)!;
		expect(byHand.invoiceId).toBe(a);
		expect(found.combination!.map((one) => one.invoiceId).sort()).toEqual([a, b].sort());
		const parts = [{ paymentId: byHand.paymentId! }, { invoiceId: b, amount: 121_000 }];
		expect(decide(db, only().id, { kind: 'split', parts })).toEqual({ ok: true });
		expect(balanceOf('bank')).toBe(242_000);
		back();
		expect([paid(a), paid(b)]).toEqual([[121_000], []]);
	});

	it('opens the line again when one payment or invoice goes, with the books still right', () => {
		const [a, b] = twoIssued();
		load(transfer);
		decide(db, only().id, both(a, b));
		removePayment(db, a, only().payments[0]!.paymentId);
		expect(only()).toMatchObject({ kind: null, payments: [], decidedAt: null });
		// The other payment stays on its invoice, and counts once.
		expect(paid(b)).toEqual([121_000]);
		expect(balanceOf('bank')).toBe(121_000);
		// It can be tied again, next to a new one.
		const kept = getInvoice(db, b)!.payments[0]!.id;
		const parts = [{ paymentId: kept }, { invoiceId: a, amount: 121_000 }];
		expect(decide(db, only().id, { kind: 'split', parts })).toEqual({ ok: true });
		expect(balanceOf('bank')).toBe(242_000);
		expect(deleteInvoice(db, a)).toEqual({ ok: true });
		expect(only().kind).toBeNull();
		expect(balanceOf('bank')).toBe(121_000);
		expect(open(b)).toBe(0);
	});
});

describe('moving to another account', () => {
	const next = 'NL02RABO0123456789';
	const salary: Entry = { amount: '10.00', way: 'CRDT', ref: 'N1' };

	it('takes the new account once it is the business IBAN, and keeps reading the old one', () => {
		saveCompany(db, { ...company, iban: OWN });
		load(coffee);
		expect(importStatements(db, [read([salary], next)])).toEqual({
			ok: false,
			reason: 'other-account'
		});
		saveCompany(db, { ...company, iban: 'nl02 rabo 0123 4567 89' });
		expect(currentIban(db)).toBe(OWN);
		expect(importStatements(db, [read([salary], next)])).toMatchObject({ added: 1, iban: next });
		expect(bankIbans(db)).toEqual([OWN, next]);
		expect(currentIban(db)).toBe(next);
		// The last movements of the old account can still be read in, also in one go.
		const last = { ...coffee, ref: 'R9' };
		expect(importStatements(db, [read([coffee, last]), read([salary], next)])).toMatchObject({
			added: 1,
			known: 2,
			otherAccount: 0
		});
		expect(listImports(db).map((file) => file.iban)).toContain(next);
		// The balance of the bank is that of the account in use.
		expect(statementBalance(db)).not.toBeNull();
	});

	it('keeps equal movements of two accounts apart', () => {
		saveCompany(db, { ...company, iban: OWN });
		load(coffee);
		saveCompany(db, { ...company, iban: next });
		expect(importStatements(db, [read([coffee], next)])).toMatchObject({ added: 1, known: 0 });
	});
});
