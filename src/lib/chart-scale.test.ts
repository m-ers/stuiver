import { describe, expect, it } from 'vitest';
import { chartTop } from './chart-scale.ts';

describe('the top of the chart', () => {
	it('is the next round amount', () => {
		expect(chartTop(345_000)).toBe(500_000);
		expect(chartTop(110_001)).toBe(200_000);
		expect(chartTop(99_999_999)).toBe(100_000_000);
	});
	it('stays where it is for an amount that is round already', () => {
		expect([chartTop(20_000), chartTop(100_000)]).toEqual([20_000, 100_000]);
	});
	it('is at least a hundred euros, so that small change stays small', () => {
		expect([chartTop(0), chartTop(2615)]).toEqual([10_000, 10_000]);
	});
});
