import { describe, expect, it } from 'vitest';
import { nl } from '../i18n/nl.ts';
import { invoiceDocument } from '../invoice-document.ts';
import { followingPeriod } from '../vat-period.ts';
import { readInvoiceForm, type LineItem } from '../invoice.ts';
import { revenueByClient } from './client-figures.ts';
import { exportYears, invoicesCsv } from './export.ts';
import { saveInvoiceForm, toInvoiceForm } from './invoice-form.ts';
import { sample, sampleCompany } from './invoice-samples.ts';
import {
	copyInvoice,
	createCreditDraft,
	createDraft,
	getInvoice,
	issueInvoice,
	updateInvoice
} from './invoices.ts';
import { listReturns, markFiled } from './vat-returns.ts';
import { readBookings } from './ledger.ts';
import { accountBalances } from '../ledger/balances.ts';
import { saveCompany } from './company.ts';

const line = (from?: string, to = from): LineItem => ({
	description: 'Onderhoud',
	quantity: 100,
	unitPrice: 36_500,
	vat: 'high',
	...(from && { period: { from, to: to! } })
});

function form(fields: Record<string, string>) {
	const data = new FormData();
	const all = {
		clientId: '1',
		invoiceDate: '04-01-2027',
		description: 'Onderhoud',
		quantity: '1',
		unitPrice: '10',
		vat: 'high',
		periodChoice: '',
		periodFrom: '',
		periodTo: '',
		...fields
	};
	for (const [name, value] of Object.entries(all)) data.append(name, value);
	return readInvoiceForm(data, ['high'], nl, undefined, '2027-01-04');
}
const periodOf = (fields: Record<string, string>) => form(fields).draft?.lines[0]!.period;

describe('the period of a line in the form', () => {
	it('is nothing, one day or a stretch of days', () => {
		expect(form({}).draft!.lines[0]).not.toHaveProperty('period');
		expect(periodOf({ periodFrom: '3-3-2027' })).toEqual({
			from: '2027-03-03',
			to: '2027-03-03'
		});
		expect(periodOf({ periodTo: '3-3-2027' })).toEqual({ from: '2027-03-03', to: '2027-03-03' });
		expect(periodOf({ periodFrom: '1-1-2027', periodTo: '31-12-2030' })).toEqual({
			from: '2027-01-01',
			to: '2030-12-31'
		});
	});

	it('takes a quick choice over what the fields hold', () => {
		expect(periodOf({ periodChoice: '2028-m2', periodFrom: '3-3-2027' })).toEqual({
			from: '2028-02-01',
			to: '2028-02-29'
		});
		expect(periodOf({ periodChoice: '2027-2' })).toEqual({ from: '2027-04-01', to: '2027-06-30' });
		expect(periodOf({ periodChoice: '2029-y' })).toEqual({ from: '2029-01-01', to: '2029-12-31' });
	});

	it('refuses what cannot be right', () => {
		const errors = (fields: Record<string, string>) => form(fields).errors.line[0];
		expect(errors({ periodFrom: '31-2-2027' })).toEqual({ periodFrom: nl.invoices.invalid.date });
		expect(errors({ periodFrom: '2-3-2027', periodTo: '1-3-2027' })).toEqual({
			periodTo: nl.invoices.invalid.periodOrder
		});
		// A slip of the keys: ended long ago, or ages long.
		expect(errors({ periodFrom: '1-3-2017' })).toEqual({
			periodFrom: nl.invoices.invalid.periodFarOff
		});
		expect(errors({ periodFrom: '1-1-2027', periodTo: '1-1-2072' })).toEqual({
			periodTo: nl.invoices.invalid.periodFarOff
		});
		// Begun long ago and still going is fine.
		expect(errors({ periodFrom: '1-1-2024', periodTo: '31-12-2026' })).toEqual({});
	});
});

describe('the period after one', () => {
	it.each([
		['a month', '2026-11-01', '2026-11-30', '2026-12-01', '2026-12-31'],
		['the last month of a year', '2026-12-01', '2026-12-31', '2027-01-01', '2027-01-31'],
		['January, before a leap day', '2028-01-01', '2028-01-31', '2028-02-01', '2028-02-29'],
		['a quarter', '2026-04-01', '2026-06-30', '2026-07-01', '2026-09-30'],
		['the last quarter of a year', '2026-10-01', '2026-12-31', '2027-01-01', '2027-03-31'],
		['a year', '2026-01-01', '2026-12-31', '2027-01-01', '2027-12-31']
	])('is the next one of its kind: %s', (_, from, to, nextFrom, nextTo) => {
		expect(followingPeriod({ from, to })).toEqual({ from: nextFrom, to: nextTo });
	});

	it.each([
		['one day', '2026-03-03', '2026-03-03'],
		['a part of a month', '2026-03-01', '2026-03-30'],
		['two months', '2026-01-01', '2026-02-28'],
		['twelve months from July', '2026-07-01', '2027-06-30'],
		['two years', '2026-01-01', '2027-12-31']
	])('is not known for %s', (_, from, to) => {
		expect(followingPeriod({ from, to })).toBeNull();
	});
});

describe('the copy of an invoice with periods', () => {
	function copyOf(lines: LineItem[]) {
		const s = sample();
		const copy = copyInvoice(s.db, s.issued(lines).id, '2027-02-01');
		if (!copy.ok) throw new Error('refused');
		return { ...copy, invoice: getInvoice(s.db, copy.id)! };
	}

	it('is for the year after, and is delivered at the end of it', () => {
		const { periods, invoice } = copyOf([line('2026-01-01', '2026-12-31')]);
		expect(periods).toBe('moved');
		expect(invoice.lines[0]!.period).toEqual({ from: '2027-01-01', to: '2027-12-31' });
		expect(invoice.invoiceDate).toBe('2027-02-01');
		expect(invoice.deliveryDate).toBe('2027-12-31');
	});

	it('says which periods it could not move on', () => {
		const some = copyOf([line('2026-12-01', '2026-12-31'), line('2027-03-03'), line()]);
		expect(some.periods).toBe('partly');
		expect(some.invoice.lines.map((one) => one.period)).toEqual([
			{ from: '2027-01-01', to: '2027-01-31' },
			undefined,
			undefined
		]);
		// What has no period any more is delivered on the day of the new invoice.
		expect(some.invoice.deliveryDate).toBe('2027-02-01');
		expect(copyOf([line('2026-07-01', '2027-06-30'), line()]).periods).toBe('dropped');
		expect(copyOf([line()]).periods).toBeNull();
	});
});

describe('an invoice with periods', () => {
	it('keeps them, shows them, and hands them to a credit note', () => {
		const s = sample();
		const issued = s.issued([line('2027-01-01', '2027-12-31'), line('2027-03-03')]);
		expect(issued.lines.map((one) => one.period)).toEqual([
			{ from: '2027-01-01', to: '2027-12-31' },
			{ from: '2027-03-03', to: '2027-03-03' }
		]);
		const document = invoiceDocument(issued, nl);
		expect(document.rows.map((row) => row.period)).toEqual([
			'Periode: 1 januari t/m 31 december 2027',
			'Leverdatum: 3 maart 2027'
		]);
		// Every line says when, so the invoice as a whole does not.
		expect(document.facts.map((fact) => fact.label)).not.toContain('Leverdatum');
		expect(toInvoiceForm(issued, 'nl-NL').lines[1]).toMatchObject({ periodFrom: '2027-03-03' });
		expect(toInvoiceForm(issued, 'nl-NL').lines[1]).not.toHaveProperty('periodTo');

		const credit = createCreditDraft(s.db, issued.id, '2027-02-01');
		if (!credit.ok) throw new Error('refused');
		expect(getInvoice(s.db, credit.id)!.lines.map((one) => one.period)).toEqual(
			issued.lines.map((one) => one.period)
		);
		expect(exportYears(s.db)).toEqual([2027]);
	});

	it('counts for a client by year, and exports every year it runs through', () => {
		const s = sample();
		s.issued([line('2027-01-01', '2029-12-31')]);
		// 1096 days, of which 2028 has 366.
		expect(revenueByClient(s.db, 2027).get(s.clientId)).toBe(12_156);
		expect(revenueByClient(s.db, 2028).get(s.clientId)).toBe(12_188);
		expect(revenueByClient(s.db, 2029).get(s.clientId)).toBe(36_500 - 12_156 - 12_188);
		expect(exportYears(s.db)).toEqual([2029, 2028, 2027]);
	});

	// The samples are dated 4 January 2027, delivered 31 December 2026.
	it.each([
		['ahead: the invoice date', line('2027-04-01', '2027-06-30'), '2027-1'],
		['ended just before: the invoice date', line('2026-12-01', '2026-12-31'), '2027-1'],
		['ended long before: when it had to be sent', line('2026-07-01', '2026-09-30'), '2026-4'],
		['no period: the delivery date as before', line(), '2027-1']
	])('goes into the VAT return of %s', (_, one, key) => {
		const s = sample();
		s.issued([one]);
		const found = listReturns(s.db, '2027-05-01').filter((period) => period.sales.length > 0);
		expect(found.map((period) => `${period.year}-${period.n}`)).toEqual([key]);
	});
});

describe('the VAT date of each line', () => {
	const priced = (unitPrice: number, from: string, vat: 'high' | 'low' = 'high'): LineItem => ({
		...line(from),
		unitPrice,
		vat
	});
	/** Changes the dates of the sample, which is of January 2027, to June. */
	function invoicedInJune(lines: LineItem[]) {
		const s = sample();
		const id = createDraft(s.db, {
			clientId: s.clientId,
			invoiceDate: '2027-06-30',
			deliveryDate: '2027-06-30',
			reference: '',
			note: '',
			lines
		});
		const result = issueInvoice(s.db, id);
		if (!result.ok) throw new Error('refused');
		return s;
	}
	const returns = (s: ReturnType<typeof sample>) =>
		listReturns(s.db, '2027-08-01')
			.filter((period) => period.sales.length > 0)
			.reverse()
			.map((period) => ({ n: period.n, sales: period.sales.map((one) => [one.base, one.vat]) }));

	it('is not moved by a later line', () => {
		const s = invoicedInJune([priced(100_000, '2027-01-10'), priced(100, '2027-06-01')]);
		expect(returns(s)).toEqual([
			{ n: 1, sales: [[100_000, 21_000]] },
			{ n: 2, sales: [[100, 21]] }
		]);
	});

	it('leaves a filed quarter as it was when a later line is added', () => {
		const s = invoicedInJune([priced(100_000, '2027-01-10')]);
		expect(markFiled(s.db, { year: 2027, unit: 'quarter', n: 1 }, '2027-07-01')).toBe('ok');
		const invoice = getInvoice(s.db, 1)!;
		const lines = [...invoice.lines, priced(100, '2027-06-01')];
		expect(updateInvoice(s.db, 1, { ...invoice, lines }).ok).toBe(true);
		const first = listReturns(s.db, '2027-08-01').find((period) => period.n === 1)!;
		expect(first.state).toBe('filed');
		expect(first.outstanding).toBeNull();
	});

	it('splits the VAT so that the parts add up to that of the invoice', () => {
		// 3 × € 0,03 at 21%: the invoice has 2 cents of VAT, rounded once over 9 cents.
		const s = invoicedInJune([
			priced(3, '2027-01-10'),
			priced(3, '2027-04-10'),
			priced(3, '2027-06-10'),
			priced(1000, '2027-01-10', 'low')
		]);
		const invoice = getInvoice(s.db, 1)!;
		const sales = returns(s).flatMap((period) => period.sales);
		expect(sales.reduce((sum, [base]) => sum + base!, 0)).toBe(invoice.totals.subtotal);
		expect(sales.reduce((sum, [, vat]) => sum + vat!, 0)).toBe(invoice.totals.vatTotal);
		// The ledger splits it the same way, and owes the client's total in the end.
		const bookings = readBookings(s.db);
		const balance = (account: string, to: string) =>
			accountBalances(bookings, { from: '2027-01-01', to }).find((one) => one.id === account)!
				.closing;
		expect(balance('vat-sales-high', '2027-03-31')).toBe(-1);
		expect(balance('vat-sales-high', '2027-12-31')).toBe(-2);
		expect(balance('receivable', '2027-12-31')).toBe(invoice.totals.total);
	});

	it('keeps both sides of a discount that nets to nothing', () => {
		const s = invoicedInJune([priced(1000, '2027-01-10'), priced(-1000, '2027-06-10')]);
		expect(returns(s)).toEqual([
			{ n: 1, sales: [[1000, 210]] },
			{ n: 2, sales: [[-1000, -210]] }
		]);
	});
});

describe('the VAT scheme and the periods', () => {
	/** Small-business scheme up to 2027, VAT from then on. */
	function changed() {
		const s = sample({ vatScheme: 'kor' });
		saveCompany(s.db, sampleCompany, '2027-01-01');
		return s;
	}

	it('follows the periods when every line has one', () => {
		const s = changed();
		const id = createDraft(s.db, {
			clientId: s.clientId,
			invoiceDate: '2027-01-04',
			// Left empty in the form, so the invoice date.
			deliveryDate: '2027-01-04',
			reference: '',
			note: '',
			lines: [{ ...line('2026-10-01', '2026-12-31'), vat: 'none' }]
		});
		const draft = getInvoice(s.db, id)!;
		expect(draft.deliveryDate).toBe('2026-12-31');
		expect(draft.seller.vatScheme).toBe('kor');
		expect(draft.totals.vatTotal).toBe(0);
		expect(toInvoiceForm(draft, 'nl-NL').deliveryDate).toBe('');
		expect(issueInvoice(s.db, id).ok).toBe(true);
		expect(invoicesCsv(s.db, 2027, nl)).toContain('31-12-2026');
	});

	it('is that of the periods in the form, whatever delivery date was typed', () => {
		const read = form({ periodFrom: '1-10-2026', periodTo: '31-12-2026', deliveryDate: 'x' });
		expect(read.errors.deliveryDate).toBeUndefined();
		expect(read.draft!.deliveryDate).toBe('2026-12-31');
	});

	it.each([
		['two lines', [line('2026-12-01'), line('2027-01-01')]],
		['one line across the change', [line('2026-12-01', '2027-01-31')]],
		['a line without a period', [line('2026-12-01'), line()]]
	])('refuses both sides of a change: %s', async (_, lines) => {
		const s = changed();
		const data = new FormData();
		data.append('clientId', String(s.clientId));
		data.append('invoiceDate', '04-01-2027');
		for (const one of lines) {
			data.append('description', 'Onderhoud');
			data.append('quantity', '1');
			data.append('unitPrice', '10');
			data.append('vat', 'high');
			data.append('periodChoice', '');
			data.append('periodFrom', one.period?.from ?? '');
			data.append('periodTo', one.period?.to ?? '');
		}
		const saved = await saveInvoiceForm(s.db, data, nl);
		expect(saved).toMatchObject({
			ok: false,
			errors: { blocked: [{ text: nl.invoices.blockers.mixedSchemes }] }
		});
	});

	it('refuses to issue a draft that a later change of scheme split', () => {
		const s = sample();
		const id = s.draft([line('2026-12-01'), line('2027-02-01')]);
		saveCompany(s.db, { ...sampleCompany, vatScheme: 'kor' }, '2027-01-01');
		expect(issueInvoice(s.db, id)).toMatchObject({
			ok: false,
			blockers: [{ kind: 'mixed-schemes' }]
		});
	});

	it('lets an issued invoice be corrected after a change of scheme, but not moved', async () => {
		const s = sample();
		const issued = s.issued([line('2026-07-01', '2027-06-30')]);
		saveCompany(s.db, { ...sampleCompany, vatScheme: 'kor' }, '2027-01-01');
		const save = (description: string, periodTo: string) => {
			const invoice = getInvoice(s.db, issued.id)!;
			const data = new FormData();
			const fields = {
				revision: String(invoice.revision),
				clientId: String(s.clientId),
				invoiceDate: invoice.invoiceDate,
				description,
				quantity: '1',
				unitPrice: '365',
				vat: 'high',
				periodChoice: '',
				periodFrom: '1-7-2026',
				periodTo
			};
			for (const [name, value] of Object.entries(fields)) data.append(name, value);
			return saveInvoiceForm(s.db, data, nl, invoice);
		};
		expect(await save('Onderhoud, verbeterd', '30-6-2027')).toMatchObject({ ok: true });
		expect(getInvoice(s.db, issued.id)!.lines[0]!.description).toBe('Onderhoud, verbeterd');
		expect(await save('Onderhoud', '31-7-2027')).toMatchObject({
			ok: false,
			errors: { blocked: [{ text: nl.invoices.blockers.mixedSchemes }] }
		});
	});
});
