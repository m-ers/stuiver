import { describe, expect, it } from 'vitest';
import {
	depreciationSchedule,
	depreciationToDate,
	isDepreciable,
	type Asset
} from './depreciation.ts';

// A laptop of € 1.500,00 without VAT, bought in April: nine months of 2026 are left.
const laptop: Asset = { date: '2026-04-02', cost: 150_000, years: 5, residualValue: 0 };

const amounts = (asset: Asset) => depreciationSchedule(asset).map((one) => one.amount);

describe('what has to be depreciated', () => {
	it('starts at € 450', () => {
		expect(isDepreciable(44_999, 2026)).toBe(false);
		expect(isDepreciable(45_000, 2026)).toBe(true);
		expect(isDepreciable(-60_000, 2026)).toBe(false);
	});
});

describe('the schedule', () => {
	it('takes a fifth a year, the first year by the month', () => {
		// € 300 a year; 9/12 of it in 2026 is € 225, and the last 3/12, € 75, in 2031.
		expect(depreciationSchedule(laptop)).toEqual([
			{ year: 2026, amount: 22_500, bookValue: 127_500 },
			{ year: 2027, amount: 30_000, bookValue: 97_500 },
			{ year: 2028, amount: 30_000, bookValue: 67_500 },
			{ year: 2029, amount: 30_000, bookValue: 37_500 },
			{ year: 2030, amount: 30_000, bookValue: 7_500 },
			{ year: 2031, amount: 7_500, bookValue: 0 }
		]);
	});

	it('stops at the residual value', () => {
		// (1500 - 300) / 8 = € 150 a year; 9/12 of it is € 112,50. 8 years end in 2034.
		const schedule = depreciationSchedule({ ...laptop, years: 8, residualValue: 30_000 });
		expect(schedule.map((one) => one.amount)).toEqual([
			11_250, 15_000, 15_000, 15_000, 15_000, 15_000, 15_000, 15_000, 3_750
		]);
		expect(schedule.at(-1)).toMatchObject({ year: 2034, bookValue: 30_000 });
	});

	it('never takes more than 20% of the cost in a year', () => {
		// Over 3 years would be € 500 a year; 20% of € 1.500 is € 300.
		expect(amounts({ ...laptop, years: 3 })).toEqual(amounts(laptop));
		// With € 600 left over, (1500 - 600) / 3 = € 300, exactly the 20%: done in 3 years.
		expect(amounts({ ...laptop, years: 3, residualValue: 60_000 })).toEqual([
			22_500, 30_000, 30_000, 7_500
		]);
	});

	it('counts the month of purchase', () => {
		expect(amounts({ ...laptop, date: '2026-12-31' })[0]).toBe(2_500);
		expect(amounts({ ...laptop, date: '2026-01-01' })).toEqual(Array(5).fill(30_000));
	});

	it('adds up to the cent', () => {
		// € 1.000,00 over 7 years is € 142,857142… a year.
		const schedule = amounts({ date: '2026-01-15', cost: 100_000, years: 7, residualValue: 0 });
		expect(schedule).toEqual([14_286, 14_285, 14_286, 14_286, 14_286, 14_285, 14_286]);
		expect(schedule.reduce((sum, amount) => sum + amount, 0)).toBe(100_000);
	});
});

describe('the depreciation up to today', () => {
	const sum = (parts: { amount: number }[]) => parts.reduce((total, one) => total + one.amount, 0);

	it('goes by the month, the running month dated today', () => {
		// € 25 a month from April.
		expect(depreciationToDate(laptop, '2026-06-10')).toEqual([
			{ date: '2026-04-30', amount: 2_500, bookValue: 147_500 },
			{ date: '2026-05-31', amount: 2_500, bookValue: 145_000 },
			{ date: '2026-06-10', amount: 2_500, bookValue: 142_500 }
		]);
	});

	it('knows the end of each month, also over the turn of a year', () => {
		const dates = depreciationToDate(laptop, '2028-03-01').map((one) => one.date);
		expect(dates).toContain('2026-12-31');
		expect(dates).toContain('2027-02-28');
		expect(dates).toContain('2028-02-29');
		expect(dates.at(-1)).toBe('2028-03-01');
	});

	it('adds up per year to the schedule, also where a month does not come out even', () => {
		for (const asset of [
			laptop,
			{ date: '2026-01-15', cost: 100_000, years: 7, residualValue: 0 },
			{ date: '2026-11-30', cost: 45_001, years: 3, residualValue: 123 }
		]) {
			const months = depreciationToDate(asset, '2045-01-01');
			for (const { year, amount } of depreciationSchedule(asset)) {
				expect(sum(months.filter((one) => one.date.startsWith(`${year}-`)))).toBe(amount);
			}
			expect(sum(months)).toBe(asset.cost - asset.residualValue);
		}
	});

	it('ends with the schedule', () => {
		// April 2026 up to and including March 2031 is 60 months.
		const done = depreciationToDate(laptop, '2040-01-01');
		expect(done).toHaveLength(60);
		expect(done.at(-1)).toMatchObject({ date: '2031-03-31', bookValue: 0 });
	});

	it('is nothing before the purchase', () => {
		expect(depreciationToDate(laptop, '2026-04-01')).toEqual([]);
	});
});
