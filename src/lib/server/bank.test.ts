import type Database from 'better-sqlite3';
import { beforeEach, describe, expect, it } from 'vitest';
import { bytes, camt, OWN, type Entry } from '../bank/samples.ts';
import { formatIban } from '../validation.ts';
import { openAmount } from '../invoice.ts';
import { nl } from '../i18n/nl.ts';
import { bankBalance } from '../ledger/bookings.ts';
import { journalCsv } from '../ledger/journal.ts';
import { readStatement } from '../bank/read.ts';
import { vatOf, type CostDetails } from '../cost.ts';
import {
	candidates,
	decide,
	decideAll,
	decideNewCost,
	getBankLine,
	importStatements,
	listBankLines,
	listImports,
	proposalsFor,
	removeImport,
	statementBalance,
	suggest,
	suggestedOpening,
	undo
} from './bank.ts';
import {
	addAccount,
	listAccounts,
	removeAccount,
	setOpening as setAccountOpening,
	type Balance
} from './bank-accounts.ts';
import { createClient } from './clients.ts';
import { saveCompany } from './company.ts';
import { createCost, deleteCost, getCost, listCosts, updateCost } from './costs.ts';
import { openDatabase } from './db.ts';
import { createDraft, deleteInvoice, getInvoice, issueInvoice, standingOf } from './invoices.ts';
import { readBalances, readBookings } from './ledger.ts';
import { addPayment, removePayment } from './payments.ts';
import { getReturn, markFiled, setReturnPaid, unmarkFiled } from './vat-returns.ts';

let db: Database.Database;
beforeEach(() => {
	db = openDatabase(':memory:');
});

const read = (entries: Entry[], iban?: string) => ({
	name: 'a.xml',
	statement: readStatement(bytes(camt(entries, { iban })))
});
const yes = (...ibans: string[]) => new Map(ibans.map((iban) => [iban, { business: true }]));
const load = (...entries: Entry[]) => importStatements(db, [read(entries)], yes(OWN));
const ibans = () => listAccounts(db).map((account) => account.iban);
const setOpening = (database: Database.Database, opening: Balance | null) =>
	setAccountOpening(database, listAccounts(database)[0]!.id, opening);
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

	it('asks before reading in an account that is not known, and reads nothing until then', () => {
		const other = 'NL02RABO0123456789';
		const both = [read([coffee]), read([coffee], other)];
		expect(importStatements(db, both)).toEqual({
			ok: false,
			reason: 'unknown-account',
			ibans: [OWN, other]
		});
		// The IBAN of the business details needs no asking.
		saveCompany(db, { ...company, iban: OWN });
		expect(importStatements(db, both)).toEqual({
			ok: false,
			reason: 'unknown-account',
			ibans: [other]
		});
		expect(lines()).toEqual([]);
		expect(ibans()).toEqual([]);
		// "No": only what is the business's is read in, and it is asked again the next time.
		const no = new Map([[other, { business: false }]]);
		expect(importStatements(db, both, no)).toMatchObject({ added: 1, otherAccount: 1 });
		expect(ibans()).toEqual([OWN]);
		expect(importStatements(db, [read([coffee], other)], no)).toEqual({
			ok: false,
			reason: 'none-business'
		});
		expect(importStatements(db, [read([coffee], other)])).toMatchObject({
			reason: 'unknown-account'
		});
		// "Yes", with a name: an account of its own from then on.
		const answer = new Map([[other, { business: true, name: ' Sparen ' }]]);
		expect(importStatements(db, both, answer)).toMatchObject({ added: 1, known: 1 });
		expect(listAccounts(db)).toMatchObject([{ iban: OWN }, { iban: other, name: 'Sparen' }]);
		expect(importStatements(db, both)).toMatchObject({ added: 0, known: 2 });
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

	it('pays the filed return of exactly that amount, until that is undone', () => {
		issued(); // € 21,00 VAT in the first quarter.
		const q1 = { year: 2026, unit: 'quarter', n: 1 } as const;
		const payment = () => getReturn(db, q1, '2026-04-20')!.filed!.payment;
		const vat = { amount: '21.00', way: 'DBIT', name: 'Belastingdienst' } as const;
		load(
			{ ...vat, ref: '1', date: '2026-03-30' },
			{ ...vat, ref: '2', date: '2026-04-18' },
			{ ...vat, ref: '3', date: '2026-04-19', amount: '20.00' }
		);
		const [early, line, other] = lines();
		const found = (one = line) => suggest(one!, candidates(db)).returns;
		expect(found()).toEqual([]);
		markFiled(db, q1, '2026-04-10');
		expect(found()).toMatchObject([q1]);
		// Not before the quarter is over, and not for another amount.
		expect([found(early), found(other)]).toEqual([[], []]);
		expect(decide(db, other!.id, { kind: 'vat', period: '2026-1' })).toMatchObject({ ok: false });

		expect(decide(db, line!.id, { kind: 'vat', period: '2026-1' }).ok).toBe(true);
		expect(payment()).toEqual({
			amount: 21,
			state: 'paid',
			on: '2026-04-18',
			bankLineId: line!.id
		});
		expect(balanceOf('vat-settled')).toBe(2100);
		// The bank says it: that is not taken back from the side of the return.
		expect(setReturnPaid(db, q1, null)).toBe(false);
		unmarkFiled(db, q1);
		expect(payment()).toMatchObject({ state: 'paid' });
		expect(found()).toEqual([]);

		undo(db, line!.id, getBankLine(db, line!.id)!.decidedAt!);
		expect(payment()).toMatchObject({ state: 'open', on: null });
		expect(found()).toMatchObject([q1]);
	});

	it('does not take a payment to a known supplier for that of a return', () => {
		issued();
		markFiled(db, { year: 2026, unit: 'quarter', n: 1 }, '2026-04-10');
		const entry = { amount: '21.00', way: 'DBIT', date: '2026-05-15' } as const;
		load({ ...entry, ref: '1', name: 'KPN B.V.' }, { ...entry, ref: '2', name: 'Belastingdienst' });
		createCost(
			db,
			{
				date: '2026-05-14',
				supplier: 'KPN Zakelijk',
				description: '',
				category: 'phone',
				total: 2100,
				vat: 'none',
				vatAmount: 0,
				deductibleVat: 0,
				paidWith: 'business'
			},
			null
		);
		const proposals = proposalsFor(lines(), candidates(db));
		const hints = lines().map((line) => [line.name, proposals.get(line.id)]);
		expect(Object.fromEntries(hints)).toMatchObject({
			'KPN B.V.': { kind: 'cost', cost: { supplier: 'KPN Zakelijk' } },
			Belastingdienst: {
				kind: 'vat',
				period: { year: 2026, unit: 'quarter', n: 1 },
				certain: false
			}
		});
	});

	it('proposes a return once, and before a cost that only has the amount', () => {
		issued();
		markFiled(db, { year: 2026, unit: 'quarter', n: 1 }, '2026-04-10');
		const entry = { amount: '21.00', way: 'DBIT', name: 'Belastingdienst' } as const;
		load({ ...entry, ref: '1', date: '2026-04-20' }, { ...entry, ref: '2', date: '2026-04-28' });
		createCost(
			db,
			{
				date: '2026-04-20',
				supplier: 'Bruna',
				description: '',
				category: 'office',
				total: 2100,
				vat: 'none',
				vatAmount: 0,
				deductibleVat: 0,
				paidWith: 'business'
			},
			null
		);
		const proposals = proposalsFor(lines(), candidates(db));
		const kinds = lines().map((line) => [line.date, proposals.get(line.id)?.kind]);
		expect(Object.fromEntries(kinds)).toMatchObject({ '2026-04-20': 'vat' });
		expect(kinds.filter(([, kind]) => kind === 'vat')).toHaveLength(1);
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
		expect(suggestedOpening(db, OWN)).toBeNull();
		load(spent);
		expect(suggestedOpening(db, OWN)).toEqual({ date: '2026-04-01', amount: 100_000 });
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

describe('a payment typed by hand', () => {
	const pay = (id: number, amount: number, confirmed = '') =>
		addPayment(db, id, { paidOn: '2026-04-01', amount }, { confirmed });

	it('is more than is open only after a yes to exactly that', () => {
		const id = issued();
		const asked = pay(id, 15_000);
		expect(asked).toEqual({
			ok: false,
			reason: 'more-than-open',
			over: { number: '2026-0001', open: 12_100, amount: 15_000 },
			confirm: `${id}:2900`
		});
		expect(paid(id)).toEqual([]);
		// Something was paid meanwhile: the earlier yes no longer counts.
		expect(pay(id, 1000)).toMatchObject({ ok: true });
		expect(pay(id, 15_000, `${id}:2900`)).toMatchObject({ confirm: `${id}:3900` });
		expect(pay(id, 15_000, `${id}:3900`)).toMatchObject({ ok: true });
		expect(paid(id)).toEqual([1000, 15_000]);
		// Paid too much already: the question names what that comes to.
		expect(pay(id, 100)).toMatchObject({
			over: { open: 0, amount: 100, owed: 3900 },
			confirm: `${id}:100`
		});
	});

	it('asks nothing for what is open or less', () => {
		const id = issued();
		expect(pay(id, 12_100)).toMatchObject({ ok: true });
	});
});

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

const SAVINGS = 'NL02RABO0123456789';
const PRIVATE = 'NL20INGB0001234567';

/** Reads in the movements of the savings account. */
const loadSavings = (...entries: Entry[]) =>
	importStatements(db, [read(entries, SAVINGS)], yes(SAVINGS));
const accountId = (iban: string) => listAccounts(db).find((account) => account.iban === iban)!.id;
const on = (iban: string, to?: string) => bankBalance(readBookings(db), accountId(iban), to);
const lineOf = (iban: string) => lines().find((line) => line.iban === iban)!;

/** Neither turnover nor costs: nothing on any revenue or expense account. */
const earned = () =>
	readBalances(db, { from: '1000-01-01', to: '9999-12-31' })
		.filter((one) => one.kind === 'revenue' || one.kind === 'expense')
		.reduce((sum, one) => sum + Math.abs(one.closing), 0);

const toSavings: Entry = { amount: '500.00', way: 'DBIT', iban: SAVINGS, date: '2026-04-02' };
const fromPayment: Entry = { amount: '500.00', way: 'CRDT', iban: OWN, date: '2026-04-03' };

describe('what each line most likely is', () => {
	const proposed = () =>
		Object.fromEntries(
			[...proposalsFor(listBankLines(db), candidates(db))].map(([id, { kind, certain }]) => [
				getBankLine(db, id)!.name,
				`${kind}${certain ? '!' : ''}`
			])
		);

	it('looks at the lines together, and only at those that are open', () => {
		issued();
		createCost(db, phone(), null);
		load(
			{ ...income, text: '' },
			{ ...income, name: 'Bakkerij Smit', amount: '25.00', text: 'taart' },
			spent,
			{ ...spent, name: 'Shell' }
		);
		expect(proposed()).toEqual({ Jansen: 'invoice!', KPN: 'cost!' });
		const kpn = lines().find((line) => line.name === 'KPN')!;
		decide(db, kpn.id, { kind: 'private' });
		// The only cost of about that day, now that the other line is no payment of it.
		expect(proposed()).toEqual({ Jansen: 'invoice!', Shell: 'cost' });
	});

	it('proposes a payment that was typed by hand instead of a second one', () => {
		const id = issued();
		addPayment(db, id, { paidOn: '2026-04-01', amount: 12_100 });
		load(income);
		const [proposal] = [...proposalsFor(listBankLines(db), candidates(db)).values()];
		expect(proposal).toMatchObject({ certain: true, invoice: { paymentId: expect.any(Number) } });
	});

	it('knows a supplier by its invoice number, and a transfer by the other account', () => {
		saveCompany(db, { ...company, iban: OWN });
		const bill = { number: 'F26-1180', dueDate: '2026-02-01', paidDate: null };
		createCost(db, { ...phone('2026-01-02'), supplier: 'Verhuur', invoice: bill }, null);
		load({ ...spent, name: 'Incasso', text: 'F26 1180' }, { ...toSavings, name: 'Sparen' });
		expect(proposed()).toEqual({ Incasso: 'cost!' });
		addAccount(db, SAVINGS, '');
		loadSavings({ ...toSavings, iban: OWN, name: 'Terug' });
		undo(db, lineOf(SAVINGS).id, lineOf(SAVINGS).decidedAt!);
		expect(proposed()).toMatchObject({ Incasso: 'cost!', Terug: 'transfer' });
	});

	it('puts the proposal first on the page of a line, and costs without a reason apart', () => {
		const near = createCost(db, phone('2026-04-01'), null);
		const old = createCost(db, phone('2026-01-01'), null);
		const other = createCost(db, { ...phone('2026-04-02'), supplier: 'Bruna' }, null);
		load(spent, { ...spent, name: 'Shell' });
		const from = candidates(db);
		const proposals = proposalsFor(lines(), from);
		const on = (name: string) => {
			const line = lines().find((one) => one.name === name)!;
			const { costs, otherCosts } = suggest(line, from, proposals.get(line.id));
			return [costs, otherCosts].map((list) => list.map((one) => one.costId));
		};
		expect(on('KPN')).toEqual([[near], [old, other]]);
		// Bruna is the only one left of about that day: worth a look.
		expect(on('Shell')).toEqual([[other], [near, old]]);
	});

	it('books several in one go, and leaves open what is not possible any more', () => {
		const id = issued();
		const costId = createCost(db, phone(), null);
		load(income, spent, coffee);
		const byName = (name: string) => lines().find((line) => line.name === name)!.id;
		// The invoice was paid in part since the screen was opened.
		addPayment(db, id, { paidOn: '2026-04-01', amount: 100 });
		const jansen = byName('Jansen');
		expect(
			decideAll(
				db,
				new Map([
					[jansen, { kind: 'invoice' as const, invoiceId: id }],
					[byName('KPN'), { kind: 'cost' as const, costId }],
					[999, { kind: 'cost' as const, costId }]
				])
			)
		).toEqual({ booked: 1, refused: [jansen, 999] });
		expect(getBankLine(db, jansen)!.kind).toBeNull();
		expect(getBankLine(db, byName('KPN'))).toMatchObject({ kind: 'cost', costId });
		expect(getBankLine(db, byName('Cafe'))!.kind).toBeNull();
		expect(getInvoice(db, id)!.payments.map((one) => one.amount)).toEqual([100]);
	});
});

describe('transfers between own accounts', () => {
	beforeEach(() => saveCompany(db, { ...company, iban: OWN }));

	it('books a transfer of which only one side is read in, to both accounts', () => {
		addAccount(db, SAVINGS, 'Sparen');
		expect(load(toSavings)).toMatchObject({ added: 1, transfers: 1 });
		expect(lineOf(OWN)).toMatchObject({ kind: 'transfer', transferAccountId: accountId(SAVINGS) });
		expect([on(OWN), on(SAVINGS)]).toEqual([-50_000, 50_000]);
		expect([balanceOf('bank'), balanceOf('transit'), earned()]).toEqual([0, 0, 0]);
	});

	it('takes both sides as one once the other is read in too', () => {
		addAccount(db, SAVINGS, '');
		load(toSavings);
		expect(loadSavings(fromPayment)).toMatchObject({ added: 1, transfers: 1 });
		expect([on(OWN), on(SAVINGS)]).toEqual([-50_000, 50_000]);
		expect([balanceOf('bank'), balanceOf('transit'), earned()]).toEqual([0, 0, 0]);
		// Between the two days the money is on its way.
		expect(balanceOf('transit', '2026-04-02')).toBe(50_000);
		expect(balanceOf('bank', '2026-04-02')).toBe(-50_000);
	});

	it('sees the transfers read in before when the other account becomes known', () => {
		load(toSavings, { amount: '10.00', way: 'DBIT', iban: PRIVATE });
		expect(lineOf(OWN).kind).toBeNull();
		expect(loadSavings(coffee)).toMatchObject({ transfers: 1 });
		// The private account was never said to be one of the business.
		expect(lines().filter((line) => line.kind === 'transfer')).toHaveLength(1);
		expect(ibans()).toEqual([OWN, SAVINGS]);
	});

	it('knows the IBAN of the business details, also before it is read in', () => {
		expect(loadSavings(fromPayment)).toMatchObject({ transfers: 1 });
		expect(ibans()).toEqual([SAVINGS, OWN]);
		expect([on(OWN), on(SAVINGS)]).toEqual([-50_000, 50_000]);
	});

	it('suggests the other side where the bank gives no IBAN, and can be taken back', () => {
		addAccount(db, SAVINGS, '');
		load(toSavings);
		loadSavings({ ...fromPayment, iban: '' });
		const other = lineOf(SAVINGS);
		expect(other.kind).toBeNull();
		expect(suggest(other, candidates(db)).transfer).toMatchObject({ iban: OWN });
		// It counts once, also while the second side is still open.
		expect(on(SAVINGS)).toBe(50_000);
		decide(db, other.id, { kind: 'transfer', accountId: accountId(OWN) });
		expect([on(OWN), on(SAVINGS), balanceOf('bank')]).toEqual([-50_000, 50_000, 0]);
		expect(undo(db, other.id, getBankLine(db, other.id)!.decidedAt!)).toBe(true);
		expect(getBankLine(db, other.id)).toMatchObject({ kind: null, transferAccountId: null });
	});

	it('refuses a transfer to the account itself or to one that is not there', () => {
		load(spent);
		const [own] = listAccounts(db);
		for (const id of [own!.id, 999]) {
			expect(decide(db, only().id, { kind: 'transfer', accountId: id })).toMatchObject({
				ok: false
			});
		}
	});

	it('takes an account away only without movements, and opens its transfers again', () => {
		addAccount(db, SAVINGS, '');
		load(toSavings);
		expect(removeAccount(db, accountId(OWN))).toBe(false);
		expect(removeAccount(db, accountId(SAVINGS))).toBe(true);
		expect(only()).toMatchObject({ kind: null, transferAccountId: null });
		expect(balanceOf('bank')).toBe(0);
	});

	it('removes a file with its transfers, and the account that only came with it', () => {
		load(coffee);
		loadSavings(fromPayment);
		const file = listImports(db).find((one) => one.iban === SAVINGS)!;
		expect(removeImport(db, file.id)).toBe(true);
		expect(ibans()).toEqual([OWN]);
	});
});

describe('several accounts', () => {
	beforeEach(() => saveCompany(db, { ...company, iban: OWN }));

	it('gives each its opening balance, its balance and the statement of its own', () => {
		load(spent);
		loadSavings({ amount: '1.00', way: 'CRDT' });
		for (const line of lines()) decide(db, line.id, { kind: 'private' });
		setAccountOpening(db, accountId(OWN), { date: '2026-04-01', amount: 100_000 });
		setAccountOpening(db, accountId(SAVINGS), { date: '2026-04-01', amount: 5000 });
		expect([on(OWN), on(SAVINGS)]).toEqual([98_790, 5100]);
		expect(balanceOf('bank')).toBe(103_890);
		expect(balanceOf('opening')).toBe(-105_000);
		for (const iban of [OWN, SAVINGS]) {
			expect(statementBalance(db, iban)).toEqual({ date: '2026-04-02', amount: 112_100 });
		}
	});

	it('keeps the total the same whichever account the invoices name', () => {
		load(spent);
		loadSavings(coffee);
		setAccountOpening(db, accountId(OWN), { date: '2026-04-01', amount: 100_000 });
		// Costs that are on no statement: one before the opening day, one after it.
		createCost(db, phone('2026-03-01'), null);
		createCost(db, phone('2026-05-01'), null);
		expect([on(OWN, '2026-04-01'), on(OWN), on(SAVINGS)]).toEqual([100_000, 98_790, 0]);
		saveCompany(db, { ...company, iban: SAVINGS });
		expect([on(OWN), on(SAVINGS)]).toEqual([100_000, -1210]);
		expect(balanceOf('bank')).toBe(98_790);
	});

	it('keeps equal movements of two accounts apart', () => {
		load(coffee);
		expect(loadSavings(coffee)).toMatchObject({ added: 1, known: 0 });
	});

	it('names the account in the journal only when there is more than one', () => {
		load(spent);
		decide(db, only().id, { kind: 'private' });
		expect(journalCsv(readBookings(db), nl)).not.toContain('Zakelijke rekening (');
		addAccount(db, SAVINGS, 'Sparen');
		expect(journalCsv(readBookings(db), nl)).toContain(`Zakelijke rekening (${formatIban(OWN)})`);
	});
});

describe('an invoice of a supplier and the bank', () => {
	const invoice: CostDetails = {
		date: '2026-03-01',
		supplier: 'Cafe',
		description: '',
		category: 'other',
		total: 250,
		vat: 'none',
		vatAmount: 0,
		deductibleVat: 0,
		paidWith: 'business',
		invoice: { number: 'C-1', dueDate: '2026-03-31', paidDate: null }
	};

	it('is paid by the movement it is tied to, and owed again when that is taken back', () => {
		const id = createCost(db, invoice, null);
		load(coffee);
		const line = lines()[0]!;
		expect(suggest(line, candidates(db)).costs.map((one) => one.costId)).toEqual([id]);
		expect(decide(db, line.id, { kind: 'cost', costId: id })).toEqual({ ok: true });
		expect(getCost(db, id)!.invoice!.paidDate).toBe(line.date);
		expect(balanceOf('payable')).toBe(0);
		// Paid once: the booking of the movement, and none of its own.
		expect(readBookings(db).map((one) => one.source.type)).toEqual(['cost', 'bank']);

		undo(db, line.id, getBankLine(db, line.id)!.decidedAt!);
		expect(getCost(db, id)!.invoice!.paidDate).toBeNull();
		expect(Math.abs(balanceOf('payable'))).toBe(250);
		expect(balanceOf('bank')).toBe(0);
	});

	it('can be entered from the movement that paid it, and goes with it', () => {
		load(coffee);
		const line = lines()[0]!;
		expect(decideNewCost(db, line.id, { ...invoice, date: line.date }, null)).toEqual({
			ok: true
		});
		expect(listCosts(db)[0]!.invoice!.paidDate).toBe(line.date);
		undo(db, line.id, getBankLine(db, line.id)!.decidedAt!);
		expect(listCosts(db)).toEqual([]);
	});
});
