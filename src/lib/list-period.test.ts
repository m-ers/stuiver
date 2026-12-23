import { describe, expect, it } from 'vitest';
import { inPeriod, readPeriod, totalsOf, yearsOf } from './list-period.ts';

const read = (text: string) => readPeriod(new URLSearchParams(text));

describe('readPeriod', () => {
	it('reads a year, a quarter and a month', () => {
		expect(read('period=2026-y')).toEqual({ year: 2026, unit: 'year', n: 1 });
		expect(read('period=2026-3')).toEqual({ year: 2026, unit: 'quarter', n: 3 });
		expect(read('period=2026-m11')).toEqual({ year: 2026, unit: 'month', n: 11 });
	});

	it('takes anything else as all periods', () => {
		for (const text of ['', 'period=2026', 'period=2026-5', 'period=2026-m13']) {
			expect(read(text), text).toBeNull();
		}
	});
});

describe('inPeriod', () => {
	const within = (period: string, dates: string[]) =>
		dates.filter((date) => inPeriod(date, read(`period=${period}`)));

	it('includes the first and the last day, and nothing around them', () => {
		const dates = ['2025-12-31', '2026-01-01', '2026-03-31', '2026-04-01', '2026-12-31'];
		expect(within('2026-1', dates)).toEqual(['2026-01-01', '2026-03-31']);
		expect(within('2026-y', dates)).toEqual(dates.slice(1));
		expect(within('2026-m4', dates)).toEqual(['2026-04-01']);
		expect(within('', dates)).toEqual(dates);
	});

	it('knows the length of February', () => {
		expect(within('2028-m2', ['2028-02-29', '2028-03-01'])).toEqual(['2028-02-29']);
	});
});

describe('yearsOf', () => {
	it('gives each year once, the latest first', () => {
		expect(yearsOf(['2025-05-01', '2026-01-01', '2025-01-01'])).toEqual([2026, 2025]);
		expect(yearsOf([])).toEqual([]);
	});
});

describe('totalsOf', () => {
	it('adds up the amounts without and with VAT, a credit note taken off', () => {
		const rows = [
			{ net: 10000, total: 12100 },
			{ net: 1000, total: 1090 },
			{ net: -1000, total: -1090 }
		];
		expect(totalsOf(rows, (row) => row)).toEqual({ count: 3, net: 10000, total: 12100 });
		expect(totalsOf(rows.slice(0, 0), (row) => row)).toEqual({ count: 0, net: 0, total: 0 });
	});
});
