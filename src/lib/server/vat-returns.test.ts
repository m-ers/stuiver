import { describe, expect, it } from 'vitest';
import { emptyCompany, type VatPeriod } from '../company.ts';
import { parsePeriod, periodDueDate, periodsBetween } from '../vat-period.ts';
import { createClient } from './clients.ts';
import { getCompany, saveCompany } from './company.ts';
import { createCost } from './costs.ts';
import { openDatabase } from './db.ts';
import { createCreditDraft, createDraft, issueInvoice } from './invoices.ts';
import { getReturn, isFiled, listReturns, markFiled, unmarkFiled } from './vat-returns.ts';

const q4 = { year: 2026, unit: 'quarter', n: 4 } as const;
const getQuarter = (...args: Parameters<typeof getReturn>) => getReturn(...args)!;

function setup(vatScheme: 'standard' | 'kor' = 'standard') {
	const db = openDatabase(':memory:');
	saveCompany(db, {
		...emptyCompany,
		name: 'Voorbeeld',
		address: 'Dorpsstraat 1',
		postcode: '1234 AB',
		city: 'Utrecht',
		kvk: '12345678',
		vatId: 'NL000099998B57',
		iban: 'NL91ABNA0417164300',
		vatScheme
	});
	const clientId = createClient(db, {
		name: 'Klant',
		contact: '',
		address: 'Marktplein 5',
		postcode: '5678 CD',
		city: 'Zwolle',
		email: '',
		kvk: '',
		vatId: '',
		paymentTermDays: null
	});
	const invoice = (invoiceDate: string, deliveryDate = invoiceDate, issue = true) => {
		const id = createDraft(db, {
			clientId,
			invoiceDate,
			deliveryDate,
			reference: '',
			note: '',
			lines: [{ description: 'Werk', quantity: 100, unitPrice: 100_000, vat: 'high' }]
		});
		if (issue) expect(issueInvoice(db, id).ok).toBe(true);
		return id;
	};
	const cost = (date: string, fields = {}) =>
		createCost(
			db,
			{
				date,
				supplier: 'Winkel',
				description: '',
				category: 'office',
				total: 12_100,
				vat: 'high',
				vatAmount: 2100,
				deductibleVat: 2100,
				paidWith: 'business',
				...fields
			},
			null
		);
	return { db, invoice, cost };
}

describe('the return of a quarter', () => {
	it('adds up the issued invoices and the costs', () => {
		const { db, invoice, cost } = setup();
		invoice('2026-10-05');
		invoice('2026-12-20', '2026-12-20', false);
		cost('2026-11-01');
		cost('2026-09-30');
		const quarter = getQuarter(db, q4, '2027-01-10');
		// € 1.000 with € 210 VAT, less € 21 input VAT: € 189 to pay.
		expect(quarter.figures['1a']).toEqual({ base: 1000, vat: 210 });
		expect(quarter.figures['5b']).toEqual({ vat: 21 });
		expect(quarter.figures.total).toBe(189);
		expect(quarter).toMatchObject({ state: 'open', drafts: 1 });
		expect(quarter.sales).toHaveLength(1);
		expect(quarter.purchases).toHaveLength(1);
	});

	it('takes an invoice that was sent late in the quarter it was due', () => {
		const { db, invoice } = setup();
		// Delivered in September, so to be sent by 15 October: that is still the fourth quarter.
		invoice('2026-12-01', '2026-09-20');
		expect(getQuarter(db, q4, '2026-12-23').figures['1a'].vat).toBe(210);
	});

	it('takes a credit note on its own date', () => {
		const { db, invoice } = setup();
		const id = invoice('2026-08-01');
		const credit = createCreditDraft(db, id, '2026-11-01');
		expect(credit.ok && issueInvoice(db, credit.id).ok).toBe(true);
		expect(
			getQuarter(db, { year: 2026, unit: 'quarter', n: 3 }, '2026-12-23').figures['1a'].vat
		).toBe(210);
		expect(getQuarter(db, q4, '2026-12-23').figures['1a'].vat).toBe(-210);
	});

	it('is remembered as filed, and shows a later change', () => {
		const { db, invoice, cost } = setup();
		invoice('2026-10-05');
		expect(markFiled(db, q4, '2026-12-31')).toBe(false);
		expect(markFiled(db, q4, '2027-01-10')).toBe(true);
		expect(isFiled(db, '2026-11-11')).toBe(true);
		expect(getQuarter(db, q4, '2027-03-01').state).toBe('filed');
		cost('2026-12-01');
		const changed = getQuarter(db, q4, '2027-03-01');
		expect(changed.state).toBe('changed');
		expect([changed.filed!.figures.total, changed.figures.total]).toEqual([210, 189]);
		unmarkFiled(db, q4);
		expect(getQuarter(db, q4, '2027-03-01').state).toBe('late');
	});

	it('is only asked in the small-business scheme when VAT is owed', () => {
		const { db, cost } = setup('kor');
		cost('2026-08-01', { vat: 'none', vatAmount: 0, deductibleVat: 0 });
		cost('2026-11-01', { vat: 'eu', total: 10_000, deductibleVat: 0 });
		const states = listReturns(db, '2027-01-10').map((quarter) => quarter.state);
		// The first quarter of 2027, the fourth of 2026 with € 21 owed, and the third.
		expect(states).toEqual(['none', 'open', 'none']);
		expect(getQuarter(db, q4, '2027-01-10').figures.total).toBe(21);
	});
});

describe('monthly and yearly returns', () => {
	const chooses = (db: ReturnType<typeof setup>['db'], vatPeriod: VatPeriod) =>
		saveCompany(db, { ...getCompany(db), vatPeriod });

	it('count what falls in the month or the year', () => {
		const { db, invoice } = setup();
		invoice('2026-10-05');
		invoice('2026-11-05');
		chooses(db, 'month');
		const october = { year: 2026, unit: 'month', n: 10 } as const;
		expect(getReturn(db, october, '2027-01-10')!.figures['1a'].vat).toBe(210);
		chooses(db, 'year');
		const year = { year: 2026, unit: 'year', n: 1 } as const;
		expect(getReturn(db, year, '2027-01-10')!.figures['1a'].vat).toBe(420);
		expect(getReturn(db, q4, '2027-01-10')).toBeNull();
	});

	it('are not used under the small-business scheme', () => {
		const { db, cost } = setup('kor');
		cost('2026-11-01', { vat: 'eu', total: 10_000, deductibleVat: 0 });
		chooses(db, 'month');
		expect(listReturns(db, '2026-12-01').map(({ unit }) => unit)).toEqual(['quarter']);
	});

	it('leave a year that was partly filed as it was', () => {
		const { db, invoice } = setup();
		invoice('2026-07-01');
		expect(markFiled(db, { year: 2026, unit: 'quarter', n: 3 }, '2026-10-02')).toBe(true);
		chooses(db, 'year');
		const keys = listReturns(db, '2027-02-01').map(({ year, unit }) => `${year} ${unit}`);
		expect(keys).toEqual(['2027 year', '2026 quarter', '2026 quarter']);
		expect(isFiled(db, '2026-08-15')).toBe(true);
		expect(isFiled(db, '2026-11-15')).toBe(false);
	});
});

describe('periods', () => {
	it('run on across years, the latest first', () => {
		expect(periodsBetween('2026-11-01', '2027-04-01', () => 'quarter')).toEqual([
			{ year: 2027, unit: 'quarter', n: 2 },
			{ year: 2027, unit: 'quarter', n: 1 },
			{ year: 2026, unit: 'quarter', n: 4 }
		]);
		expect(parsePeriod('2026-4')).toEqual(q4);
		expect(parsePeriod('2026-m12')).toEqual({ year: 2026, unit: 'month', n: 12 });
		expect(parsePeriod('2026-y')).toEqual({ year: 2026, unit: 'year', n: 1 });
		expect(parsePeriod('2026-5')).toBeNull();
	});

	it('are due at the end of the month after, a year before 1 April', () => {
		expect(periodDueDate(q4)).toBe('2027-01-31');
		expect(periodDueDate({ year: 2027, unit: 'month', n: 1 })).toBe('2027-02-28');
		expect(periodDueDate({ year: 2026, unit: 'year', n: 1 })).toBe('2027-03-31');
	});
});
