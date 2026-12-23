import { describe, expect, it } from 'vitest';
import { rulesFor } from './rules/index.ts';
import {
	invoiceTotals,
	isReversed,
	isSaleVat,
	lineAmount,
	vatFromInclusive,
	vatOnExclusive,
	vatPercent,
	vatRateOf
} from './vat.ts';

const rules = rulesFor(2026);

describe('kinds of VAT', () => {
	it('charges the rate of the year, and nothing when the VAT is reversed or absent', () => {
		expect(vatPercent('high', rules)).toBe(21);
		expect(vatPercent('low', rules)).toBe(9);
		for (const kind of ['zero', 'reverse-high', 'reverse-low', 'none'] as const) {
			expect(vatPercent(kind, rules)).toBe(0);
		}
	});

	it('knows which rate reversed VAT is about', () => {
		expect(vatRateOf('high', rules)).toBe(21);
		expect(vatRateOf('reverse-high', rules)).toBe(21);
		expect(vatRateOf('low', rules)).toBe(9);
		expect(vatRateOf('reverse-low', rules)).toBe(9);
		expect(vatRateOf('zero', rules)).toBe(0);
		expect(vatRateOf('none', rules)).toBeNull();
		expect(isReversed('reverse-low')).toBe(true);
		expect(isReversed('zero')).toBe(false);
	});

	it('recognises its own kinds only', () => {
		expect(isSaleVat('reverse-high')).toBe(true);
		expect(isSaleVat('reverse')).toBe(false);
		expect(isSaleVat(21)).toBe(false);
	});
});

describe('lineAmount', () => {
	it('multiplies the number by the price', () => {
		// 7,5 hours at € 85,00 = € 637,50
		expect(lineAmount(750, 8500)).toBe(63_750);
		// 3 pieces at € 19,99 = € 59,97
		expect(lineAmount(300, 1999)).toBe(5997);
	});

	it('rounds to whole cents', () => {
		// 0,33 hour at € 85,00 = € 28,05 exactly
		expect(lineAmount(33, 8500)).toBe(2805);
		// 1,25 at € 0,99 = € 1,2375 → € 1,24
		expect(lineAmount(125, 99)).toBe(124);
		// 0,5 at € 0,25 = € 0,125 → € 0,13
		expect(lineAmount(50, 25)).toBe(13);
	});

	it('mirrors a negative number or price, for a credit note or a discount', () => {
		expect(lineAmount(-750, 8500)).toBe(-63_750);
		expect(lineAmount(50, -25)).toBe(-13);
	});

	it('refuses a number or price in the wrong unit, even when the product is whole', () => {
		// 7.5 × 8500 = 63 750 is whole, but 7,5 hours has to be given as 750.
		expect(() => lineAmount(7.5, 8500)).toThrow(RangeError);
		expect(() => lineAmount(750, 0.5)).toThrow(RangeError);
		expect(() => lineAmount(NaN, 8500)).toThrow(RangeError);
	});
});

describe('vatOnExclusive', () => {
	it('takes the percentage of an amount without VAT', () => {
		// 21% of € 637,50 = € 133,875 → € 133,88
		expect(vatOnExclusive(63_750, 21)).toBe(13_388);
		// 9% of € 40,00 = € 3,60
		expect(vatOnExclusive(4000, 9)).toBe(360);
		// 21% of € 2,50 = € 0,525 → € 0,53
		expect(vatOnExclusive(250, 21)).toBe(53);
		// 9% of € 0,50 = € 0,045 → € 0,05
		expect(vatOnExclusive(50, 9)).toBe(5);
		expect(vatOnExclusive(10_000, 0)).toBe(0);
		// The largest percentage it takes: 100% of € 100,00 = € 100,00
		expect(vatOnExclusive(10_000, 100)).toBe(10_000);
	});

	it('refuses a percentage or an amount in the wrong unit', () => {
		// 21% is 21: not 0.21, and not 2100 hundredths of a percent.
		for (const percent of [0.21, 2100, 101, -21, NaN]) {
			expect(() => vatOnExclusive(10_000, percent), String(percent)).toThrow(RangeError);
		}
		expect(() => vatOnExclusive(0.5, 20)).toThrow(RangeError);
	});
});

describe('vatFromInclusive', () => {
	it('finds the VAT inside an amount that includes it', () => {
		// € 121,00 including 21%: 121 × 21 / 121 = € 21,00
		expect(vatFromInclusive(12_100, 21)).toBe(2100);
		// € 10,00 including 9%: 10 × 9 / 109 = € 0,8257 → € 0,83
		expect(vatFromInclusive(1000, 9)).toBe(83);
		// € 59,99 including 21%: 59,99 × 21 / 121 = € 10,4115 → € 10,41
		expect(vatFromInclusive(5999, 21)).toBe(1041);
		expect(vatFromInclusive(5999, 0)).toBe(0);
	});

	it('refuses a percentage or an amount in the wrong unit', () => {
		for (const percent of [0.21, 2100, 101, -21, NaN]) {
			expect(() => vatFromInclusive(12_100, percent), String(percent)).toThrow(RangeError);
		}
		expect(() => vatFromInclusive(0.5, 20)).toThrow(RangeError);
	});
});

describe('invoiceTotals', () => {
	it('adds VAT to a single line', () => {
		// € 637,50 + 21% (€ 133,88) = € 771,38
		expect(invoiceTotals([{ amount: 63_750, vat: 'high' }], rules)).toEqual({
			subtotal: 63_750,
			vat: [{ kind: 'high', percent: 21, rate: 21, base: 63_750, amount: 13_388 }],
			vatTotal: 13_388,
			total: 77_138
		});
	});

	it('keeps the rates apart, in a fixed order', () => {
		const totals = invoiceTotals(
			[
				{ amount: 1000, vat: 'zero' },
				{ amount: 4000, vat: 'low' },
				{ amount: 6000, vat: 'high' },
				{ amount: 4000, vat: 'high' }
			],
			rules
		);
		// € 100,00 at 21% = € 21,00; € 40,00 at 9% = € 3,60; € 10,00 at 0%
		expect(totals).toEqual({
			subtotal: 15_000,
			vat: [
				{ kind: 'high', percent: 21, rate: 21, base: 10_000, amount: 2100 },
				{ kind: 'low', percent: 9, rate: 9, base: 4000, amount: 360 },
				{ kind: 'zero', percent: 0, rate: 0, base: 1000, amount: 0 }
			],
			vatTotal: 2460,
			total: 17_460
		});
	});

	it('rounds the VAT on the total per rate, not per line', () => {
		// Three lines of € 0,50 at 9%. Per line that would be 3 × € 0,05 = € 0,15;
		// on the total it is 9% of € 1,50 = € 0,135 → € 0,14.
		const line = { amount: 50, vat: 'low' } as const;
		expect(invoiceTotals([line, line, line], rules).vatTotal).toBe(14);
	});

	it('charges no VAT when it is reversed to the customer or does not apply', () => {
		expect(invoiceTotals([{ amount: 40_000, vat: 'reverse-high' }], rules)).toEqual({
			subtotal: 40_000,
			vat: [{ kind: 'reverse-high', percent: 0, rate: 21, base: 40_000, amount: 0 }],
			vatTotal: 0,
			total: 40_000
		});
		// Reversed work at the low rate stays apart: the invoice names each rate.
		expect(
			invoiceTotals(
				[
					{ amount: 40_000, vat: 'reverse-high' },
					{ amount: 10_000, vat: 'reverse-low' }
				],
				rules
			).vat
		).toEqual([
			{ kind: 'reverse-high', percent: 0, rate: 21, base: 40_000, amount: 0 },
			{ kind: 'reverse-low', percent: 0, rate: 9, base: 10_000, amount: 0 }
		]);
		// The small-business scheme (KOR) and exempt businesses: no VAT on the invoice.
		expect(invoiceTotals([{ amount: 40_000, vat: 'none' }], rules).total).toBe(40_000);
	});

	it('makes a credit note the exact opposite of its invoice', () => {
		const invoice = invoiceTotals(
			[
				{ amount: 63_750, vat: 'high' },
				{ amount: 50, vat: 'low' }
			],
			rules
		);
		const credit = invoiceTotals(
			[
				{ amount: -63_750, vat: 'high' },
				{ amount: -50, vat: 'low' }
			],
			rules
		);
		expect(credit.vatTotal).toBe(-invoice.vatTotal);
		expect(credit.total).toBe(-invoice.total);
		expect(invoice.total).toBe(63_750 + 13_388 + 50 + 5);
	});

	it('refuses amounts that are not whole cents and rates that are not whole percents', () => {
		// The two halves add up to a whole cent, but neither line is one.
		const half = { amount: 0.5, vat: 'high' } as const;
		expect(() => invoiceTotals([half, half], rules)).toThrow(RangeError);
		expect(() => invoiceTotals([{ amount: 0.5, vat: 'none' }], rules)).toThrow(RangeError);
		const wrong = { ...rules, vatRates: { high: 0.21, low: 0.09 } };
		expect(() => invoiceTotals([{ amount: 10_000, vat: 'high' }], wrong)).toThrow(RangeError);
	});

	it('gives zeroes for an invoice without lines', () => {
		expect(invoiceTotals([], rules)).toEqual({ subtotal: 0, vat: [], vatTotal: 0, total: 0 });
	});
});
