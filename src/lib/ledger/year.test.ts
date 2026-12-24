import { describe, expect, it } from 'vitest';
import { nextToFile, type PeriodState } from '../vat-period.ts';
import { nl } from '../i18n/nl.ts';
import { costBookings, invoiceBookings, type Booking } from './bookings.ts';
import { journalCsv, readJournalSort, sortJournal } from './journal.ts';
import { ledgerYears, monthlyAmounts, yearOverview } from './year.ts';

const invoice = (date: string, paidOn: string | null) =>
	invoiceBookings({
		id: 1,
		number: '2025-0001',
		clientName: 'Bakkerij Jansen',
		invoiceDate: date,
		total: 12_100,
		vat: [{ kind: 'high', percent: 21, base: 10_000, amount: 2100 }],
		payments: paidOn ? [{ id: 1, paidOn, amount: 12_100 }] : []
	});

const cost = (date: string, paidWith: 'business' | 'private', supplier = 'Bruna') =>
	costBookings({
		id: 1,
		date,
		supplier,
		description: '',
		category: 'office',
		total: 1210,
		vat: 'high',
		vatAmount: 210,
		deductibleVat: 210,
		paidWith
	});

const bookings: Booking[] = [
	...invoice('2025-12-20', '2026-01-05').slice(0, 1),
	...cost('2025-12-28', 'private'),
	...invoice('2025-12-20', '2026-01-05').slice(1),
	...cost('2026-03-02', 'business')
];

/** Assets equal equity and liabilities. */
const balances = (year: number) => {
	const overview = yearOverview(bookings, year);
	expect(overview.assetsTotal).toBe(overview.equityTotal + overview.liabilitiesTotal);
	return overview;
};

describe('yearOverview', () => {
	it('gives the result of the first year and a balance that balances', () => {
		const overview = balances(2025);
		expect(overview).toMatchObject({
			revenueTotal: 10_000,
			expenseTotal: 1000,
			result: 9000,
			privatePutIn: 1210,
			earlierResult: 0,
			// € 21,00 of VAT owed less € 2,10 to get back.
			vatDue: 1890,
			assetsTotal: 12_100
		});
		expect(overview.assets).toEqual([
			{ account: 'bank', amount: 0 },
			{ account: 'receivable', amount: 12_100 }
		]);
		expect(overview.liabilities).toEqual([]);
	});

	it('carries the result of earlier years on in the equity', () => {
		expect(balances(2026)).toMatchObject({
			revenueTotal: 0,
			expenseTotal: 1000,
			result: -1000,
			earlierResult: 9000,
			privatePutIn: 1210,
			// € 121,00 came in and € 12,10 went out.
			assetsTotal: 10_890,
			vatDue: 1680
		});
	});

	it('is empty without bookings', () => {
		expect(yearOverview([], 2026)).toMatchObject({
			result: 0,
			assetsTotal: 0,
			equityTotal: 0,
			liabilitiesTotal: 0
		});
	});
});

describe('monthlyAmounts and ledgerYears', () => {
	it('adds turnover and costs up per month', () => {
		const months = monthlyAmounts(bookings, 2025);
		expect(months).toHaveLength(12);
		expect(months[11]).toEqual({ revenue: 10_000, expenses: 1000 });
		expect(months[0]).toEqual({ revenue: 0, expenses: 0 });
	});

	it('lists every year from the first booking', () => {
		expect(ledgerYears(bookings, 2027)).toEqual([2027, 2026, 2025]);
		expect(ledgerYears([], 2026)).toEqual([2026]);
	});
});

describe('the journal', () => {
	it('shows the newest first, unless a column is chosen', () => {
		const dates = (query: string) =>
			sortJournal(bookings, readJournalSort(new URLSearchParams(query))).map((b) => b.date);
		expect(dates('')).toEqual(['2026-03-02', '2026-01-05', '2025-12-28', '2025-12-20']);
		expect(dates('sort=date&dir=asc')).toEqual([...dates('')].reverse());
		expect(dates('sort=amount&dir=desc').slice(0, 2)).toEqual(['2026-01-05', '2025-12-20']);
		expect(dates('sort=nonsense')).toEqual(dates(''));
	});

	it('writes a file that a Dutch spreadsheet reads, without formulas in it', () => {
		const csv = journalCsv(cost('2026-03-02', 'business', '=1+1; "x"'), nl);
		expect(csv.startsWith('\ufeffBoeking;Datum;')).toBe(true);
		expect(csv.split('\r\n').slice(1)).toEqual([
			`1;02-03-2026;Kosten;;"'=1+1; ""x""";Kantoorartikelen;10,00;`,
			`1;02-03-2026;Kosten;;"'=1+1; ""x""";Voorbelasting;2,10;`,
			`1;02-03-2026;Kosten;;"'=1+1; ""x""";Zakelijke rekening;;12,10`,
			''
		]);
	});
});

describe('nextToFile', () => {
	const periods = (...states: PeriodState[]) => states.map((state, i) => ({ i, state }));

	it('takes the oldest return that is over and not filed, else the running one', () => {
		// The latest period comes first.
		expect(nextToFile(periods('running', 'open', 'late', 'filed'))?.i).toBe(2);
		expect(nextToFile(periods('running', 'filed', 'changed'))?.i).toBe(0);
		expect(nextToFile(periods('none', 'filed'))).toBeNull();
	});
});

describe('the balance sheet', () => {
	it('shows the opening balance apart and the VAT set off', () => {
		const overview = yearOverview(
			[
				...bookings,
				{
					date: '2026-01-01',
					source: { type: 'opening', id: 1 },
					reference: '',
					party: '',
					lines: [
						{ account: 'bank', amount: 5000 },
						{ account: 'opening', amount: -5000 }
					]
				}
			],
			2026
		);
		expect(overview.openingBalance).toBe(5000);
		expect(overview.privatePutIn).toBe(1210);
		expect(overview.liabilities.some((row) => row.account.startsWith('vat-'))).toBe(false);
		expect(overview.assetsTotal).toBe(overview.equityTotal + overview.liabilitiesTotal);
	});
});
