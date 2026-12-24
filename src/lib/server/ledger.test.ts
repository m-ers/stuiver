import type Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import type { ClientDetails } from '../client.ts';
import type { Company } from '../company.ts';
import { openAmount, type DraftInput, type LineItem } from '../invoice.ts';
import { monthlyAmounts, yearOverview } from '../ledger/year.ts';
import { revenueByClient, usualDaysToPay } from './client-figures.ts';
import { createClient } from './clients.ts';
import { saveCompany } from './company.ts';
import { createCost, deleteCost, getCost, setPaid, updateCost } from './costs.ts';
import { openDatabase } from './db.ts';
import {
	createCreditDraft,
	createDraft,
	deleteInvoice,
	getInvoice,
	issueInvoice,
	standingOf,
	updateInvoice
} from './invoices.ts';
import { readBalances, readBookings } from './ledger.ts';
import { addPayment } from './payments.ts';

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
	contact: '',
	address: 'Molenweg 3',
	postcode: '5678 CD',
	city: 'Broodstad',
	email: '',
	kvk: '',
	vatId: '',
	paymentTermDays: null
};

const line = (unitPrice: number): LineItem => ({
	description: 'Advies',
	quantity: 100,
	unitPrice,
	vat: 'high'
});

/** Records a payment of all that is open. */
function payInFull(db: ReturnType<typeof openDatabase>, id: number, paidOn: string) {
	const amount = openAmount(standingOf(getInvoice(db, id)!));
	expect(addPayment(db, id, { paidOn, amount })).toMatchObject({ ok: true });
}

function setup(changes: Partial<Company> = {}) {
	const db = openDatabase(':memory:');
	saveCompany(db, { ...company, ...changes });
	const clientId = createClient(db, client);
	const input = (unitPrice: number): DraftInput => ({
		clientId,
		invoiceDate: '2026-03-01',
		deliveryDate: '2026-03-01',
		reference: '',
		note: '',
		lines: [line(unitPrice)]
	});
	const issued = (unitPrice: number) => {
		const id = createDraft(db, input(unitPrice));
		expect(issueInvoice(db, id)).toMatchObject({ ok: true });
		return id;
	};
	/** The closing balances of the year, without the accounts that stand at nothing. */
	const closing = () =>
		Object.fromEntries(
			readBalances(db, { from: '2026-01-01', to: '2026-12-31' })
				.filter((balance) => balance.closing !== 0)
				.map((balance) => [balance.id, balance.closing])
		);
	return { db, input, issued, closing };
}

describe('the ledger of the database', () => {
	it('leaves drafts out', () => {
		const { db, input } = setup();
		createDraft(db, input(10_000));
		expect(readBookings(db)).toEqual([]);
	});

	it('follows invoices and costs', () => {
		const { db, issued, closing } = setup();
		const id = issued(10_000);
		const costId = createCost(
			db,
			{
				date: '2026-03-02',
				supplier: 'Bruna',
				description: '',
				category: 'office',
				total: 1210,
				vat: 'high',
				vatAmount: 210,
				deductibleVat: 210,
				paidWith: 'business'
			},
			null
		);
		payInFull(db, id, '2026-03-10');
		// € 121,00 came in and € 12,10 went out.
		expect(closing()).toEqual({
			bank: 10_890,
			'vat-input': 210,
			'vat-sales-high': -2100,
			'revenue-high': -10_000,
			'expense-office': 1000
		});
		expect(readBookings(db)[0]).toMatchObject({
			party: 'Bakkerij Jansen',
			reference: '2026-0001'
		});

		deleteCost(db, costId);
		deleteInvoice(db, id);
		expect(readBookings(db)).toEqual([]);
	});

	it('depreciates a purchase as it was stored, until it is changed back', () => {
		const { db } = setup();
		const laptop = {
			date: '2026-04-02',
			supplier: 'Coolblue',
			description: 'Laptop',
			category: 'equipment' as const,
			total: 181_500,
			vat: 'high' as const,
			vatAmount: 31_500,
			deductibleVat: 31_500,
			paidWith: 'business' as const,
			depreciation: { years: 5, residualValue: 30_000 }
		};
		const id = createCost(db, laptop, null);
		expect(getCost(db, id)).toMatchObject({ depreciation: { years: 5, residualValue: 30_000 } });

		const year = () =>
			Object.fromEntries(
				readBalances(db, { from: '2026-01-01', to: '2026-12-31' }, '2026-12-23')
					.filter((balance) => balance.closing !== 0)
					.map((balance) => [balance.id, balance.closing])
			);
		// (1500 - 300) / 5 = € 240 a year; 9 months of it is € 180.
		expect(year()).toEqual({
			bank: -181_500,
			'vat-input': 31_500,
			'fixed-assets': 132_000,
			depreciation: 18_000
		});

		updateCost(db, id, { ...laptop, depreciation: null }, 'keep');
		expect(getCost(db, id)).not.toHaveProperty('depreciation');
		expect(year()).toEqual({ bank: -181_500, 'vat-input': 31_500, 'expense-equipment': 150_000 });
	});

	it('books a cost paid with private money as money put in', () => {
		const { db, closing } = setup();
		createCost(
			db,
			{
				date: '2026-03-02',
				supplier: 'Bruna',
				description: '',
				category: 'office',
				total: 1210,
				vat: 'high',
				vatAmount: 210,
				deductibleVat: 210,
				paidWith: 'private'
			},
			null
		);
		// The business account is not touched.
		expect(closing()).toEqual({ private: -1210, 'vat-input': 210, 'expense-office': 1000 });
	});

	it('leaves the difference open when a paid invoice is raised', () => {
		const { db, input, issued, closing } = setup();
		const id = issued(10_000);
		payInFull(db, id, '2026-03-10');
		updateInvoice(db, id, input(15_000));
		// € 181,50 charged, € 121,00 paid.
		expect(closing()).toMatchObject({ bank: 12_100, receivable: 6050 });
	});

	it('shows money to pay back when a paid invoice is lowered', () => {
		const { db, input, issued, closing } = setup();
		const id = issued(10_000);
		payInFull(db, id, '2026-03-10');
		updateInvoice(db, id, input(5000));
		expect(closing()).toMatchObject({ bank: 12_100, receivable: -6050 });
	});

	it('shows money to pay back when a paid invoice is credited', () => {
		const { db, issued, closing } = setup();
		const id = issued(10_000);
		payInFull(db, id, '2026-03-10');
		const credit = createCreditDraft(db, id, '2026-03-20');
		if (!credit.ok) throw new Error(credit.reason);
		issueInvoice(db, credit.id);
		expect(closing()).toEqual({ bank: 12_100, receivable: -12_100 });
	});

	it('books both payments of a raised invoice, and what goes back after a credit note', () => {
		const { db, input, issued, closing } = setup();
		const id = issued(10_000);
		payInFull(db, id, '2026-03-10');
		updateInvoice(db, id, input(15_000));
		payInFull(db, id, '2026-04-02');
		expect(
			readBookings(db)
				.filter((one) => one.source.type === 'payment')
				.map((one) => [one.date, one.lines[0]!.amount])
		).toEqual([
			['2026-03-10', 12_100],
			['2026-04-02', 6050]
		]);
		const credit = createCreditDraft(db, id, '2026-04-03');
		if (!credit.ok) throw new Error(credit.reason);
		issueInvoice(db, credit.id);
		addPayment(db, id, { paidOn: '2026-04-05', amount: -18_150 });
		// Nothing was earned, nobody owes anything and the account is where it started.
		expect(closing()).toEqual({});
	});

	it('books the turnover of a small business without VAT', () => {
		const { issued, closing } = setup({ vatScheme: 'kor', vatId: '' });
		issued(10_000);
		expect(closing()).toEqual({ receivable: 10_000, 'revenue-untaxed': -10_000 });
	});
});

describe('turnover on the delivery date', () => {
	const year = (db: ReturnType<typeof openDatabase>, of: number) =>
		yearOverview(readBookings(db), of);
	const issue = (
		{ db, input }: ReturnType<typeof setup>,
		invoiceDate: string,
		deliveryDate: string
	) => {
		const id = createDraft(db, { ...input(10_000), invoiceDate, deliveryDate });
		expect(issueInvoice(db, id)).toMatchObject({ ok: true });
		return id;
	};
	/** Turnover of both years, after checking that both balance sheets balance. */
	const turnover = (db: ReturnType<typeof openDatabase>) =>
		[2026, 2027].map((of) => {
			const overview = year(db, of);
			expect(overview.assetsTotal).toBe(overview.equityTotal + overview.liabilitiesTotal);
			return overview.revenueTotal;
		});

	it('counts an invoice made in the new year for work of the old one', () => {
		const at = setup();
		issue(at, '2027-01-05', '2026-12-28');
		expect(turnover(at.db)).toEqual([10_000, 0]);
		expect(year(at.db, 2027).earlierResult).toBe(10_000);
		expect(monthlyAmounts(readBookings(at.db), 2026)[11]!.revenue).toBe(10_000);
	});

	it('counts an invoice made ahead in the year of the work, also when paid before it', () => {
		const at = setup();
		const id = issue(at, '2026-12-15', '2027-01-05');
		expect(turnover(at.db)).toEqual([0, 10_000]);
		// Owed by the client, the VAT owed on, and the rest still to be earned.
		expect(year(at.db, 2026)).toMatchObject({ assetsTotal: 12_100, liabilitiesTotal: 12_100 });
		payInFull(at.db, id, '2026-12-20');
		expect(turnover(at.db)).toEqual([0, 10_000]);
		expect(year(at.db, 2026)).toMatchObject({ assetsTotal: 12_100, equityTotal: 0 });
		expect(year(at.db, 2027)).toMatchObject({ assetsTotal: 12_100, liabilitiesTotal: 2100 });
	});

	it('takes turnover back in the year it was counted in, for a credit note of a later year', () => {
		const at = setup();
		const id = issue(at, '2026-12-28', '2026-12-28');
		const credit = createCreditDraft(at.db, id, '2027-02-01');
		if (!credit.ok) throw new Error(credit.reason);
		expect(issueInvoice(at.db, credit.id)).toMatchObject({ ok: true });
		expect(turnover(at.db)).toEqual([0, 0]);
		expect(year(at.db, 2027)).toMatchObject({ assetsTotal: 0, equityTotal: 0 });
	});

	it('leaves the old year as it was when the credit note comes a year later', () => {
		const at = setup();
		const id = issue(at, '2026-12-01', '2026-12-01');
		const credit = createCreditDraft(at.db, id, '2027-02-01');
		if (!credit.ok) throw new Error(credit.reason);
		expect(issueInvoice(at.db, credit.id)).toMatchObject({ ok: true });
		expect(turnover(at.db)).toEqual([0, 0]);
		// At the end of 2026 the client still owed it, and the VAT was owed on.
		const before = year(at.db, 2026);
		expect(before.assets.find((row) => row.account === 'receivable')?.amount).toBe(12_100);
		expect(before.vatDue).toBe(2100);
		expect(year(at.db, 2027)).toMatchObject({ assetsTotal: 0, liabilitiesTotal: 0 });
	});

	it('counts an invoice and its credit note together when the delivery is a year later', () => {
		const at = setup();
		const id = issue(at, '2026-12-15', '2027-01-05');
		const credit = createCreditDraft(at.db, id, '2026-12-16');
		if (!credit.ok) throw new Error(credit.reason);
		expect(issueInvoice(at.db, credit.id)).toMatchObject({ ok: true });
		expect(turnover(at.db)).toEqual([0, 0]);
		for (const of of [2026, 2027]) {
			expect(year(at.db, of)).toMatchObject({ assetsTotal: 0, liabilitiesTotal: 0 });
		}
	});
});

describe('an invoice of a supplier', () => {
	const owed = {
		date: '2026-12-01',
		supplier: 'Drukkerij',
		description: 'Folders',
		category: 'marketing' as const,
		total: 12_100,
		vat: 'high' as const,
		vatAmount: 2100,
		deductibleVat: 2100,
		paidWith: 'business' as const,
		invoice: { number: 'D-1', dueDate: '2026-12-31', paidDate: null }
	};
	const balance = (db: Database.Database, account: string, to = '2027-12-31') =>
		readBalances(db, { from: '2026-01-01', to }, '2027-12-31').find((one) => one.id === account)
			?.closing ?? 0;

	it('is a debt until it is marked as paid, and leaves the bank alone until then', () => {
		const db = openDatabase(':memory:');
		const id = createCost(db, owed, null);
		expect(balance(db, 'payable')).not.toBe(0);
		expect(Math.abs(balance(db, 'payable'))).toBe(12_100);
		expect(balance(db, 'bank')).toBe(0);
		expect(balance(db, 'private')).toBe(0);

		expect(setPaid(db, id, { date: '2027-01-05', with: 'private' })).toBe(true);
		expect(Math.abs(balance(db, 'payable', '2026-12-31'))).toBe(12_100);
		expect(balance(db, 'payable')).toBe(0);
		expect(Math.abs(balance(db, 'private'))).toBe(12_100);
		expect(balance(db, 'bank')).toBe(0);

		expect(setPaid(db, id, null)).toBe(true);
		expect(getCost(db, id)!.invoice!.paidDate).toBeNull();
		expect(balance(db, 'private')).toBe(0);
	});

	it('cannot mark a receipt as paid', () => {
		const db = openDatabase(':memory:');
		const id = createCost(db, { ...owed, invoice: null }, null);
		expect(setPaid(db, id, { date: '2027-01-05', with: 'private' })).toBe(false);
		expect(balance(db, 'payable')).toBe(0);
	});
});

describe('the figures of a client', () => {
	it('count turnover by the delivery date, without VAT, and the days it takes to pay', () => {
		const db = openDatabase(':memory:');
		saveCompany(db, company);
		const clientId = createClient(db, client);
		const issued = (deliveryDate: string, invoiceDate: string) => {
			const id = createDraft(db, {
				clientId,
				invoiceDate,
				deliveryDate,
				reference: '',
				note: '',
				lines: [{ description: 'Werk', quantity: 100, unitPrice: 10_000, vat: 'high' }]
			});
			issueInvoice(db, id);
			return id;
		};
		const old = issued('2026-12-20', '2027-01-03');
		issued('2027-02-01', '2027-02-01');
		expect(revenueByClient(db, 2026).get(clientId)).toBe(10_000);
		expect(revenueByClient(db, 2027).get(clientId)).toBe(10_000);
		expect(usualDaysToPay(db, clientId)).toBeNull();
		addPayment(db, old, { paidOn: '2027-01-13', amount: 12_100 });
		expect(usualDaysToPay(db, clientId)).toBe(10);
	});
});
