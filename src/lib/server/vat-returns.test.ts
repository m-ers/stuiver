import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { bytes, camt, OWN } from '../bank/samples.ts';
import { readStatement } from '../bank/read.ts';
import { emptyCompany, type VatPeriod } from '../company.ts';
import { emptyCostForm } from '../cost.ts';
import { parsePeriod, periodDueDate, periodKey, periodsBetween } from '../vat-period.ts';
import { importStatements } from './bank.ts';
import { createClient } from './clients.ts';
import { getCompany, saveCompany, vatPeriods } from './company.ts';
import { saveDraft } from './cost-drafts.ts';
import { createCost, deleteCost } from './costs.ts';
import { openDatabase } from './db.ts';
import { migrate } from './migrate.ts';
import { migrations } from './migrations/index.ts';
import { createCreditDraft, createDraft, issueInvoice } from './invoices.ts';
import {
	getReturn,
	isFiled,
	listReturns,
	markCorrected,
	markDeclared,
	markFiled,
	setReturnPaid,
	unmarkCorrected,
	unmarkFiled
} from './vat-returns.ts';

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
		expect(markFiled(db, q4, '2026-12-31')).toBe('no');
		expect(markFiled(db, q4, '2027-01-10')).toBe('ok');
		expect(isFiled(db, '2026-11-11')).toBe(true);
		expect(getQuarter(db, q4, '2027-03-01').state).toBe('filed');
		cost('2026-12-01');
		const changed = getQuarter(db, q4, '2027-03-01');
		expect(changed.state).toBe('changed');
		expect([changed.filed!.figures.total, changed.outstanding!.total]).toEqual([210, -21]);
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

describe('corrections', () => {
	const q3 = { year: 2026, unit: 'quarter', n: 3 } as const;

	it('go into the next return when small, and are not counted twice', () => {
		const { db, invoice } = setup();
		invoice('2026-08-01');
		expect(markFiled(db, q3, '2026-10-02')).toBe('ok');
		// A forgotten invoice of € 1.000 in the filed quarter: € 210 more VAT.
		invoice('2026-09-01');
		expect(getQuarter(db, q3, '2026-12-23').outstanding).toMatchObject({
			total: 210,
			carriedTo: q4
		});
		const next = getQuarter(db, q4, '2027-01-10');
		expect(next.figures.total).toBe(210);
		expect(next.corrections).toEqual([{ period: q3, total: 210 }]);

		expect(markFiled(db, q4, '2027-01-10', next.figures)).toBe('ok');
		expect(getQuarter(db, q3, '2027-02-01')).toMatchObject({
			state: 'filed',
			filed: { locked: true, figures: { total: 210 } }
		});
		expect(getQuarter(db, q4, '2027-02-01').state).toBe('filed');
		unmarkFiled(db, q3);
		expect(getQuarter(db, q3, '2027-02-01').state).toBe('filed');
	});

	it('are filed separately when large', () => {
		const { db, invoice } = setup();
		invoice('2026-08-01');
		markFiled(db, q3, '2026-10-02');
		// Five more of € 210: € 1.050, which is over the € 1.000.
		for (let i = 0; i < 5; i++) invoice('2026-09-01');
		expect(getQuarter(db, q3, '2026-12-23').outstanding).toMatchObject({
			total: 1050,
			carriedTo: null
		});
		expect(getQuarter(db, q4, '2026-12-23').figures.total).toBe(0);
		const shown = getQuarter(db, q3, '2026-12-23').corrected!;
		expect(shown['1a']).toEqual({ base: 6000, vat: 1260 });
		expect(markCorrected(db, q3, '2026-12-23', { ...shown, total: 1 })).toBe('stale');
		expect(markCorrected(db, q3, '2026-12-23', shown)).toBe('ok');
		expect(getQuarter(db, q3, '2026-12-23').figures).toEqual(shown);
		unmarkFiled(db, q3);
		expect(getQuarter(db, q3, '2026-12-23').filed).not.toBeNull();
		expect(getQuarter(db, q3, '2026-12-23')).toMatchObject({
			state: 'filed',
			outstanding: null,
			filed: { correctedOn: '2026-12-23' }
		});
	});

	it('can be taken back without losing the return as filed', () => {
		const { db, invoice } = setup();
		invoice('2026-08-01');
		markFiled(db, q3, '2026-10-02');
		for (let i = 0; i < 5; i++) invoice('2026-09-01');
		markCorrected(db, q3, '2026-12-23');
		unmarkCorrected(db, q3);
		expect(getQuarter(db, q3, '2026-12-23').outstanding?.total).toBe(1050);
	});

	it('go on a return after the last one filed, not into a gap', () => {
		const { db, invoice } = setup();
		invoice('2026-02-01');
		markFiled(db, { year: 2026, unit: 'quarter', n: 1 }, '2026-04-02');
		markFiled(db, q3, '2026-10-02');
		invoice('2026-03-01');
		const first = getQuarter(db, { year: 2026, unit: 'quarter', n: 1 }, '2026-12-23');
		expect(first.outstanding?.carriedTo).toEqual(q4);
	});

	it('do not take along what a later return already declared', () => {
		const { db, invoice } = setup();
		invoice('2026-08-01');
		markFiled(db, q3, '2026-10-02');
		for (let i = 0; i < 4; i++) invoice('2026-09-01');
		markFiled(db, q4, '2027-01-02');
		for (let i = 0; i < 4; i++) invoice('2026-09-01');
		// € 210 filed and € 840 carried: of the € 1.890 in the quarter, € 1.050 is its own.
		expect(getQuarter(db, q3, '2027-01-10').corrected?.total).toBe(1050);
	});

	it('are kept one by one', () => {
		const { db, invoice } = setup();
		invoice('2026-08-01');
		markFiled(db, q3, '2026-10-02');
		for (let i = 0; i < 5; i++) invoice('2026-09-01');
		markCorrected(db, q3, '2026-11-01');
		for (let i = 0; i < 5; i++) invoice('2026-09-02');
		markCorrected(db, q3, '2026-12-01');
		unmarkCorrected(db, q3, 2);
		// Pressed twice: the screen still showed two.
		unmarkCorrected(db, q3, 2);
		expect(getQuarter(db, q3, '2026-12-23')).toMatchObject({
			outstanding: { total: 1050 },
			filed: { correctedOn: '2026-11-01', figures: { total: 1260 } }
		});
	});

	it('count together towards the limit', () => {
		const { db, invoice } = setup();
		const q2 = { year: 2026, unit: 'quarter', n: 2 } as const;
		invoice('2026-05-01');
		invoice('2026-08-01');
		markFiled(db, q2, '2026-07-02');
		markFiled(db, q3, '2026-10-02');
		// € 840 in each of the two: together over € 1.000.
		for (let i = 0; i < 4; i++) {
			invoice('2026-06-01');
			invoice('2026-09-01');
		}
		expect(getQuarter(db, q2, '2026-12-23').outstanding?.carriedTo).toEqual(q4);
		expect(getQuarter(db, q3, '2026-12-23').outstanding?.carriedTo).toBeNull();
		expect(getQuarter(db, q4, '2026-12-23').figures.total).toBe(840);
	});

	it('are not recorded from a screen with other figures', () => {
		const { db, invoice } = setup();
		invoice('2026-10-05');
		const shown = getQuarter(db, q4, '2027-01-10').figures;
		invoice('2026-11-05');
		expect(markFiled(db, q4, '2027-01-10', shown)).toBe('stale');
		expect(getQuarter(db, q4, '2027-01-10').filed).toBeNull();
	});

	it('keep a filed period in the list after its documents are gone', () => {
		const { db, cost } = setup();
		const id = cost('2026-02-01');
		markFiled(db, { year: 2026, unit: 'quarter', n: 1 }, '2026-04-02');
		deleteCost(db, id);
		const list = listReturns(db, '2026-12-23');
		expect(list.at(-1)).toMatchObject({ n: 1, state: 'changed' });
	});

	it('warn about a draft in the period it will count in', () => {
		const { db, invoice } = setup();
		// Delivered in March and dated in July: it was to be sent by 15 April.
		invoice('2026-07-01', '2026-03-05', false);
		expect(getQuarter(db, { year: 2026, unit: 'quarter', n: 2 }, '2026-12-23').drafts).toBe(1);
		expect(getQuarter(db, q3, '2026-12-23').drafts).toBe(0);
	});
});

describe('what was on the return already', () => {
	const q1 = { year: 2027, unit: 'quarter', n: 1 } as const;
	const today = '2027-01-10';

	it('is not declared a second time', () => {
		const { db, invoice, cost } = setup();
		cost('2026-10-05');
		markFiled(db, q4, today);
		// The return was made elsewhere, and this invoice was on it.
		invoice('2026-12-10');
		const changed = getQuarter(db, q4, today);
		expect(changed.outstanding).toMatchObject({ total: 210, carriedTo: q1 });
		expect(getQuarter(db, q1, today).figures.total).toBe(210);

		const { difference } = changed.outstanding!;
		expect(markDeclared(db, q4, today, { ...difference, total: 1 })).toBe('stale');
		expect(markDeclared(db, q4, today, difference)).toBe('ok');
		expect(getQuarter(db, q4, today)).toMatchObject({
			state: 'filed',
			outstanding: null,
			figures: { '1a': { base: 1000, vat: 210 }, total: 189 },
			filed: { payment: { amount: 189, state: 'open' } }
		});
		expect(getQuarter(db, q1, today)).toMatchObject({ corrections: [], figures: { total: 0 } });
		expect(markDeclared(db, q4, today)).toBe('no');
	});

	it('leaves what a later return and a separate correction declared', () => {
		const { db, invoice } = setup();
		const q3 = { year: 2026, unit: 'quarter', n: 3 } as const;
		invoice('2026-08-01');
		markFiled(db, q3, '2026-10-02');
		invoice('2026-09-01');
		markFiled(db, q4, today);
		for (let i = 0; i < 5; i++) invoice('2026-09-02');
		markCorrected(db, q3, today);
		invoice('2026-09-03');
		expect(getQuarter(db, q3, today).outstanding?.total).toBe(210);
		markDeclared(db, q3, today);
		// € 210 filed first and € 210 by mistake left out of it; € 1.050 went separately.
		expect(getQuarter(db, q3, today)).toMatchObject({
			outstanding: null,
			filed: { figures: { total: 1470 }, payment: { amount: 420 } }
		});
		expect(getQuarter(db, q4, today)).toMatchObject({ state: 'filed', figures: { total: 210 } });
	});
});

describe('paying a filed return', () => {
	const today = '2027-01-10';
	const payment = (db: ReturnType<typeof setup>['db'], period = q4) =>
		getQuarter(db, period, today).filed?.payment;

	it('is open until a day is given, and keeps the return filed from then on', () => {
		const { db, invoice } = setup();
		invoice('2026-10-05');
		expect(setReturnPaid(db, q4, '2027-01-12')).toBe(false);
		markFiled(db, q4, today);
		expect(payment(db)).toEqual({ amount: 210, state: 'open', on: null, bankLineId: null });
		expect(setReturnPaid(db, q4, '2027-01-12')).toBe(true);
		expect(payment(db)).toMatchObject({ state: 'paid', on: '2027-01-12' });
		unmarkFiled(db, q4);
		expect(payment(db)).toMatchObject({ state: 'paid' });
		setReturnPaid(db, q4, null);
		expect(payment(db)).toMatchObject({ state: 'open' });
		unmarkFiled(db, q4);
		expect(getQuarter(db, q4, today).filed).toBeNull();
	});

	it('is about what was filed, not about what changed later', () => {
		const { db, invoice, cost } = setup();
		invoice('2026-10-05');
		markFiled(db, q4, today);
		for (let i = 0; i < 6; i++) invoice('2026-11-05');
		expect(payment(db)?.amount).toBe(210);
		markCorrected(db, q4, today);
		expect(payment(db)?.amount).toBe(210);

		// A small correction does go along, and is paid with the return that holds it.
		cost('2026-12-05');
		const q1 = { year: 2027, unit: 'quarter', n: 1 } as const;
		markFiled(db, q1, '2027-04-02');
		expect(getQuarter(db, q1, '2027-04-02').filed?.payment?.amount).toBe(-21);
	});

	it('is not asked for a return that came to nothing', () => {
		const { db, cost } = setup();
		cost('2026-10-05', { vat: 'none', vatAmount: 0, deductibleVat: 0 });
		markFiled(db, q4, today);
		expect(getQuarter(db, q4, today).filed).toMatchObject({ payment: null });
	});

	it('can be taken back after the return turned out to come to nothing', () => {
		const { db, cost } = setup();
		cost('2026-10-05');
		markFiled(db, q4, today);
		setReturnPaid(db, q4, '2027-01-12');
		cost('2026-10-06', { total: -12_100, vatAmount: -2100, deductibleVat: -2100 });
		markDeclared(db, q4, today);
		// A recorded payment keeps the return filed, so it has to stay in sight.
		expect(payment(db)).toMatchObject({ amount: 0, state: 'paid', on: '2027-01-12' });
		setReturnPaid(db, q4, null);
		expect(payment(db)).toBeNull();
		unmarkFiled(db, q4);
		expect(getQuarter(db, q4, today).filed).toBeNull();
	});

	it('is taken as settled for returns from before it was kept, when they were due', () => {
		const old = new Database(':memory:');
		migrate(
			old,
			migrations.filter((one) => one.version < 20)
		);
		const now = new Date();
		const [from, to] = [-2, 1].map((years) => `${now.getUTCFullYear() + years}-01-01`);
		const periods = (['month', 'quarter', 'year'] as const).flatMap((unit) =>
			periodsBetween(from!, to!, () => unit)
		);
		const add = old.prepare(
			"INSERT INTO vat_return (period, filed_on, figures) VALUES (?, ?, '{}')"
		);
		for (const period of periods) add.run(periodKey(period), from);
		migrate(old, migrations);
		const paidOn = old.prepare('SELECT paid_on FROM vat_return WHERE period = ?').pluck();
		for (const period of periods) {
			const settled = periodDueDate(period) < now.toISOString().slice(0, 10);
			expect([periodKey(period), paidOn.get(periodKey(period))]).toEqual([
				periodKey(period),
				settled ? '' : null
			]);
		}
	});
});

describe('what still has to be worked on in a period', () => {
	it('counts unfinished costs and bank lines by their own day', () => {
		const { db, cost } = setup();
		cost('2026-10-05');
		const draft = (date: string) =>
			saveDraft(db, null, { ...emptyCostForm('2027-01-02'), supplier: 'Gamma', date }, 'keep');
		draft('2026-12-30');
		draft('2027-01-02');
		draft('');
		const entry = { amount: '10.00', way: 'DBIT', name: 'Gamma' } as const;
		const statement = readStatement(
			bytes(
				camt([
					{ ...entry, ref: '1', date: '2026-12-30' },
					{ ...entry, ref: '2', date: '2027-01-02' }
				])
			)
		);
		importStatements(db, [{ name: 'a.xml', statement }], new Map([[OWN, { business: true }]]));
		expect(getQuarter(db, q4, '2027-01-10')).toMatchObject({ costDrafts: 1, bankLines: 1 });
	});
});

describe('monthly and yearly returns', () => {
	const chooses = (db: ReturnType<typeof setup>['db'], vatPeriod: VatPeriod, since?: number) =>
		saveCompany(db, { ...getCompany(db), vatPeriod }, undefined, since);

	it('start in the year that was chosen, and leave the years before it', () => {
		const { db, invoice } = setup();
		invoice('2026-11-05');
		invoice('2027-01-05');
		chooses(db, 'year', 2027);
		const open = listReturns(db, '2027-01-10').map((one) => [
			periodKey(one),
			one.state,
			periodDueDate(one)
		]);
		expect(open).toEqual([
			['2027-y', 'running', '2028-03-31'],
			['2026-4', 'open', '2027-01-31']
		]);
		// Whoever did file 2026 per year says so.
		chooses(db, 'quarter', 2027);
		expect(vatPeriods(db)).toEqual([{ since: 0, period: 'quarter' }]);
		chooses(db, 'year', 2026);
		expect(listReturns(db, '2027-01-10').map(periodKey)).toEqual(['2027-y', '2026-y']);
		chooses(db, 'month', 2028);
		expect(vatPeriods(db)).toEqual([
			{ since: 0, period: 'quarter' },
			{ since: 2026, period: 'year' },
			{ since: 2028, period: 'month' }
		]);
	});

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
		expect(markFiled(db, { year: 2026, unit: 'quarter', n: 3 }, '2026-10-02')).toBe('ok');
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
