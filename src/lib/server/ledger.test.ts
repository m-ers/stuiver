import { describe, expect, it } from 'vitest';
import type { ClientDetails } from '../client.ts';
import type { Company } from '../company.ts';
import { openAmount, type DraftInput, type LineItem } from '../invoice.ts';
import { createClient } from './clients.ts';
import { saveCompany } from './company.ts';
import { createCost, deleteCost, getCost, updateCost } from './costs.ts';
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
