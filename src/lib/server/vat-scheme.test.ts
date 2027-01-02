import Database from 'better-sqlite3';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { emptyCompany, readCompanyForm, toFormValues, type Company } from '../company.ts';
import { readCostForm } from '../cost.ts';
import { nl } from '../i18n/nl.ts';
import { periodKey } from '../vat-period.ts';
import { ALWAYS } from '../vat-scheme.ts';
import { createClient } from './clients.ts';
import { getCompany, saveCompany, vatSchemeOn, vatSchemes } from './company.ts';
import { createCost, getCost } from './costs.ts';
import { openDatabase } from './db.ts';
import { migrate } from './migrate.ts';
import { migrations } from './migrations/index.ts';
import { createDraft, getInvoice, issueInvoice, updateInvoice } from './invoices.ts';
import { bringCostsAlong, leftBehind } from './scheme-change.ts';
import { listReturns, markFiled } from './vat-returns.ts';

const company: Company = {
	...emptyCompany,
	name: 'Voorbeeld',
	address: 'Dorpsstraat 1',
	postcode: '1234 AB',
	city: 'Utrecht',
	kvk: '12345678',
	vatId: 'NL000099998B57',
	iban: 'NL91ABNA0417164300'
};

/** A business that charged VAT and takes part in the small-business scheme from 2027. */
function setup() {
	const db = openDatabase(':memory:');
	saveCompany(db, company);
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
	const draft = (invoiceDate: string, deliveryDate = invoiceDate) =>
		createDraft(db, {
			clientId,
			invoiceDate,
			deliveryDate,
			reference: '',
			note: '',
			lines: [{ description: 'Werk', quantity: 100, unitPrice: 100_000, vat: 'high' }]
		});
	const switchToKor = () => saveCompany(db, { ...company, vatScheme: 'kor' }, '2027-01-01');
	return { db, clientId, draft, switchToKor };
}

describe('after a change of VAT scheme', () => {
	it('issues a December draft with VAT, and one supplied in January without', () => {
		const { db, draft, switchToKor } = setup();
		const december = draft('2026-12-15');
		// Invoiced in January for work of December: the day of supply counts.
		const late = draft('2027-01-05', '2026-12-30');
		const january = draft('2027-01-05');
		switchToKor();
		for (const id of [december, late, january]) expect(issueInvoice(db, id).ok).toBe(true);
		expect(getInvoice(db, december)!.totals.vatTotal).toBe(21_000);
		expect(getInvoice(db, late)!.totals.vatTotal).toBe(21_000);
		expect(getInvoice(db, january)!.totals.vatTotal).toBe(0);
		expect(getInvoice(db, january)!.seller.vatScheme).toBe('kor');
	});

	it('leaves an issued invoice as it was', () => {
		const { db, clientId, draft } = setup();
		const id = draft('2027-02-01');
		issueInvoice(db, id);
		saveCompany(db, { ...company, vatScheme: 'kor' }, '2027-01-01');
		expect(getInvoice(db, id)!.totals.vatTotal).toBe(21_000);
		const { lines, invoiceDate, deliveryDate } = getInvoice(db, id)!;
		updateInvoice(db, id, {
			clientId,
			invoiceDate,
			deliveryDate,
			reference: 'nieuw',
			note: '',
			lines
		});
		expect(getInvoice(db, id)!.totals.vatTotal).toBe(21_000);
	});

	it('deducts the VAT of a cost by the date of the receipt', () => {
		const { db, switchToKor } = setup();
		switchToKor();
		const read = (date: string) => {
			const form = new FormData();
			const fields = { date, supplier: 'Winkel', category: 'office', total: '121', vat: 'high' };
			for (const [name, value] of Object.entries(fields)) form.set(name, value);
			return readCostForm(form, (day) => vatSchemeOn(db, day), nl, '2027-01-20').cost!;
		};
		expect(read('28-12-2026')).toMatchObject({ vat: 'high', deductibleVat: 2100 });
		expect(read('04-01-2027')).toMatchObject({ vat: 'none', deductibleVat: 0 });

		// The other way round: a receipt from the KOR, entered after VAT is charged again.
		saveCompany(db, company, '2028-01-01');
		expect(vatSchemeOn(db, '2027-12-28')).toBe('kor');
		expect(vatSchemeOn(db, '2028-01-01')).toBe('standard');
	});

	it('asks no return for the quarters under the small-business scheme', () => {
		const { db, draft, switchToKor } = setup();
		issueInvoice(db, draft('2026-12-10'));
		switchToKor();
		for (const date of ['2027-02-01', '2027-08-01']) issueInvoice(db, draft(date));
		saveCompany(db, company, '2028-01-01');
		const states = Object.fromEntries(
			listReturns(db, '2028-05-15').map((one) => [periodKey(one), one.state])
		);
		expect(states).toEqual({
			'2026-4': 'late',
			'2027-1': 'none',
			'2027-2': 'none',
			'2027-3': 'none',
			'2027-4': 'none',
			// VAT again: a return for every quarter, with nothing on it too.
			'2028-1': 'late',
			'2028-2': 'running'
		});
	});

	it('does not carry a correction into a quarter that needs no return', () => {
		const { db, draft, switchToKor } = setup();
		issueInvoice(db, draft('2026-11-10'));
		markFiled(db, { year: 2026, unit: 'quarter', n: 4 }, '2027-01-10');
		issueInvoice(db, draft('2026-12-10'));
		switchToKor();
		const q4 = listReturns(db, '2027-05-01').find((one) => periodKey(one) === '2026-4')!;
		expect(q4.outstanding).toMatchObject({ carriedTo: null, total: 210 });
	});
});

describe('what was entered before the change was filled in', () => {
	const cost = (db: ReturnType<typeof setup>['db'], date: string, fields = {}) =>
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
	const firstQuarter = (db: ReturnType<typeof setup>['db']) =>
		listReturns(db, '2027-02-01').find((one) => periodKey(one) === '2027-1')!;

	it('follows the new scheme once the owner says so', () => {
		const { db, draft, switchToKor } = setup();
		const december = cost(db, '2026-12-31');
		const january = cost(db, '2027-01-02');
		const abroad = cost(db, '2027-01-03', { vat: 'eu', total: 10_000 });
		cost(db, '2027-01-04', { vat: 'none', vatAmount: 0, deductibleVat: 0 });
		issueInvoice(db, draft('2027-01-05'));
		expect(leftBehind(db)).toBeNull();
		switchToKor();
		expect(firstQuarter(db).figures['5b'].vat).toBe(42);
		expect(leftBehind(db)).toEqual({
			since: '2027-01-01',
			costs: 2,
			invoices: ['2027-0001'],
			withoutVat: 0
		});

		bringCostsAlong(db);
		expect(firstQuarter(db).figures['5b'].vat).toBe(0);
		expect(getCost(db, december)).toMatchObject({ vat: 'high', deductibleVat: 2100 });
		expect(getCost(db, january)).toMatchObject({ vat: 'none', vatAmount: 0, total: 12_100 });
		// VAT from abroad is still owed, and is no longer deducted.
		expect(getCost(db, abroad)).toMatchObject({ vat: 'eu', vatAmount: 2100, deductibleVat: 0 });
		// An invoice that was sent stays as it was sent.
		expect(leftBehind(db)).toMatchObject({ costs: 0, invoices: ['2027-0001'] });
	});

	it('is named when VAT is charged again, as only the receipts tell what it was', () => {
		const { db, draft, switchToKor } = setup();
		switchToKor();
		const none = { vat: 'none', vatAmount: 0, deductibleVat: 0 };
		for (const date of ['2027-03-31', '2027-04-01', '2027-06-30']) cost(db, date, none);
		issueInvoice(db, draft('2027-03-31'));
		issueInvoice(db, draft('2027-04-01'));
		saveCompany(db, company, '2027-04-01');
		const since = '2027-04-01';
		const invoices = ['2027-0002'];
		expect(leftBehind(db)).toEqual({ since, costs: 0, invoices, withoutVat: 2 });
		markFiled(db, { year: 2027, unit: 'quarter', n: 2 }, '2027-07-01');
		expect(leftBehind(db)).toMatchObject({ withoutVat: 0 });
	});

	it('is named too when the change itself is taken back', () => {
		const { db, draft, switchToKor } = setup();
		const shop = cost(db, '2027-01-02');
		const abroad = cost(db, '2027-01-03', { vat: 'eu', total: 10_000 });
		switchToKor();
		bringCostsAlong(db);
		issueInvoice(db, draft('2027-01-05'));
		const since = '2027-01-01';
		saveCompany(db, company, since);
		// Only the first scheme is left, so the day comes from the form.
		expect(vatSchemes(db)).toHaveLength(1);
		const invoices = ['2027-0001'];
		expect(leftBehind(db, since)).toEqual({ since, costs: 1, invoices, withoutVat: 1 });
		bringCostsAlong(db, since);
		expect(getCost(db, abroad)).toMatchObject({ vatAmount: 2100, deductibleVat: 2100 });
		expect(getCost(db, shop)).toMatchObject({ vat: 'none' });
		expect(leftBehind(db, since)).toMatchObject({ costs: 0, withoutVat: 1 });
	});

	it('stays as it is in a period that was filed', () => {
		const { db, switchToKor } = setup();
		const filed = cost(db, '2027-01-02');
		cost(db, '2027-04-02');
		markFiled(db, { year: 2027, unit: 'quarter', n: 1 }, '2027-04-03');
		switchToKor();
		expect(leftBehind(db)?.costs).toBe(1);
		bringCostsAlong(db);
		expect(getCost(db, filed)).toMatchObject({ vat: 'high', deductibleVat: 2100 });
	});
});

describe('the recorded schemes', () => {
	it('counts the first one for every date', () => {
		const db = openDatabase(':memory:');
		saveCompany(db, { ...company, vatScheme: 'kor' }, '2027-01-01');
		expect(vatSchemes(db)).toEqual([{ since: ALWAYS, scheme: 'kor' }]);
	});

	it('keeps earlier ones, and drops a planned change that is taken back', () => {
		const { db, switchToKor } = setup();
		switchToKor();
		// Saving something else changes nothing.
		saveCompany(db, { ...company, vatScheme: 'kor', city: 'Elders' });
		expect(vatSchemes(db)).toEqual([
			{ since: ALWAYS, scheme: 'standard' },
			{ since: '2027-01-01', scheme: 'kor' }
		]);
		saveCompany(db, company, '2027-01-01');
		expect(vatSchemes(db)).toEqual([{ since: ALWAYS, scheme: 'standard' }]);
		expect(getCompany(db).vatScheme).toBe('standard');
	});

	it('gives an existing database the scheme it has, for every date', () => {
		const file = join(mkdtempSync(join(tmpdir(), 'stuiver-scheme-')), 'stuiver.db');
		const old = new Database(file);
		migrate(
			old,
			migrations.filter((one) => one.version < 10)
		);
		old
			.prepare(
				`INSERT INTO company (id, name, address, postcode, city, kvk, vat_id, vat_scheme,
				iban, account_holder, email, phone, payment_term_days, updated_at)
			 VALUES (1, 'Oud', '', '', '', '', '', 'exempt', '', '', '', '', 14, '')`
			)
			.run();
		old.close();
		const db = openDatabase(file);
		expect(vatSchemes(db)).toEqual([{ since: ALWAYS, scheme: 'exempt' }]);
		db.close();
	});
});

describe('the year a filing period starts in', () => {
	const read = (since?: string) => {
		const form = new FormData();
		for (const [name, value] of Object.entries(toFormValues(company, '2027-01-02'))) {
			form.set(name, value);
		}
		if (since !== undefined) form.set('vatPeriodSince', since);
		return readCompanyForm(form, nl, 'standard', '2027-01-02').periodSince;
	};

	it('is this year, unless one of the other years is chosen', () => {
		expect(read()).toBe(2027);
		expect(read('2026')).toBe(2026);
		expect(read('2028')).toBe(2028);
		for (const other of ['', '1900', '2050', 'x']) expect(read(other)).toBe(2027);
	});
});

describe('the company form', () => {
	const read = (vatScheme: string, since: string, saved?: Company['vatScheme']) => {
		const form = new FormData();
		const values = toFormValues(company, '2026-12-23');
		for (const [name, value] of Object.entries(values)) form.set(name, value);
		form.set('vatScheme', vatScheme);
		form.set('vatSchemeSince', since);
		return readCompanyForm(form, nl, saved, '2026-12-23');
	};

	it('asks since when only for another scheme than the saved one', () => {
		expect(read('kor', '01-01-2027', 'standard').since).toBe('2027-01-01');
		expect(read('standard', '', 'standard')).toMatchObject({ errors: {}, since: undefined });
		expect(read('kor', '').errors).toEqual({});
		expect(read('kor', '', 'standard').errors.vatSchemeSince).toBe(
			nl.company.vatSchemeSinceMissing
		);
		for (const since of ['31-02-2027', '01-01-1927', '01-01-2029']) {
			expect(read('kor', since, 'standard').errors.vatSchemeSince).toBe(
				nl.company.vatSchemeSinceInvalid
			);
		}
	});
});
