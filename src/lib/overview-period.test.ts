import { describe, expect, it } from 'vitest';
import { monthsOf, neighbour, otherLength, overviewPeriod } from './overview-period.ts';

const years = [2027, 2026];
const today = '2026-12-23';
const year = { year: 2026, unit: 'year', n: 1 } as const;

describe('the period of the start page', () => {
	it('is this year unless the address names another with data', () => {
		expect(overviewPeriod(null, today, years)).toEqual(year);
		expect(overviewPeriod('2027-m3', today, years)).toEqual({ year: 2027, unit: 'month', n: 3 });
		expect(overviewPeriod('1999-y', today, years)).toEqual(year);
		expect(overviewPeriod('nonsense', today, years)).toEqual(year);
	});

	it('is the year that still has to be closed, as long as there is data for it', () => {
		const january = '2027-01-02';
		const now = { year: 2027, unit: 'year', n: 1 };
		expect(overviewPeriod(null, january, years, 2026)).toEqual(year);
		expect(overviewPeriod('2027-y', january, years, 2026)).toEqual(now);
		expect(overviewPeriod(null, january, [2027], 2026)).toEqual(now);
	});

	it('changes length around today, or else at its end', () => {
		expect(otherLength(year, 'month', today)).toEqual({ year: 2026, unit: 'month', n: 12 });
		expect(otherLength(year, 'quarter', today)).toEqual({ year: 2026, unit: 'quarter', n: 4 });
		expect(otherLength({ year: 2026, unit: 'quarter', n: 2 }, 'month', today)).toEqual({
			year: 2026,
			unit: 'month',
			n: 6
		});
	});

	it('steps over the turn of a year, but not outside the data', () => {
		const december = { year: 2026, unit: 'month', n: 12 } as const;
		expect(neighbour(december, 1, years)).toEqual({ year: 2027, unit: 'month', n: 1 });
		expect(neighbour({ year: 2027, unit: 'quarter', n: 1 }, -1, years)).toEqual({
			year: 2026,
			unit: 'quarter',
			n: 4
		});
		expect(neighbour(year, -1, years)).toBeNull();
	});

	it('knows its months', () => {
		expect(monthsOf(year)).toEqual({ first: 0, end: 12 });
		expect(monthsOf({ year: 2026, unit: 'quarter', n: 4 })).toEqual({ first: 9, end: 12 });
		expect(monthsOf({ year: 2026, unit: 'month', n: 2 })).toEqual({ first: 1, end: 2 });
	});
});
