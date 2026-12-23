import { describe, expect, it } from 'vitest';
import {
	quarterDates,
	quarterOf,
	roundForReturn,
	saleVatDate,
	sumBoxes,
	vatReturn,
	vatReturnDueDate,
	type Purchase,
	type Sale
} from './vat-return.ts';

describe('vatReturn', () => {
	// One quarter of a business that charges VAT, worked out by hand.
	const sales: Sale[] = [
		{ vat: 'high', base: 125_000, vatAmount: 26_250 }, // € 1.250,00 + 21% = € 262,50
		{ vat: 'high', base: 63_750, vatAmount: 13_388 }, // € 637,50 + 21% = € 133,88
		{ vat: 'low', base: 20_000, vatAmount: 1800 }, // € 200,00 + 9% = € 18,00
		{ vat: 'reverse-high', base: 30_000, vatAmount: 0 }, // € 300,00, VAT reversed to the customer
		{ vat: 'reverse-low', base: 10_000, vatAmount: 0 } // € 100,00, reversed at the low rate
	];
	const purchases: Purchase[] = [
		// A laptop: € 1.000,00 + € 210,00 Dutch VAT.
		{ vat: 'dutch', base: 100_000, vatAmount: 21_000, deductibleVat: 21_000 },
		// A business lunch: € 50,00 + € 4,50 VAT, which may not be deducted.
		{ vat: 'dutch', base: 5000, vatAmount: 450, deductibleVat: 0 },
		// Software from another EU country, € 119,40: 21% = € 25,074 → € 25,07, owed and deducted.
		{ vat: 'eu', base: 11_940, vatAmount: 2507, deductibleVat: 2507 },
		// A service from outside the EU, € 48,00: 21% = € 10,08, owed and deducted.
		{ vat: 'outside-eu', base: 4800, vatAmount: 1008, deductibleVat: 1008 }
	];

	it('adds everything up per box, to the cent', () => {
		expect(sumBoxes(sales, purchases)).toEqual({
			'1a': { base: 188_750, vat: 39_638 }, // 1.250,00 + 637,50 and 262,50 + 133,88
			'1b': { base: 20_000, vat: 1800 },
			'1e': { base: 40_000 },
			'2a': { base: 0, vat: 0 },
			'4a': { base: 4800, vat: 1008 },
			'4b': { base: 11_940, vat: 2507 },
			'5b': { vat: 24_515 } // 210,00 + 25,07 + 10,08
		});
	});

	it('fills in the return in whole euros, rounded in your favour', () => {
		expect(vatReturn(sales, purchases)).toEqual({
			'1a': { base: 1887, vat: 396 }, // € 1.887,50 and € 396,38, both down
			'1b': { base: 200, vat: 18 },
			'1e': { base: 400 },
			'2a': { base: 0, vat: 0 },
			'4a': { base: 48, vat: 10 }, // € 10,08 down
			'4b': { base: 119, vat: 25 }, // € 119,40 and € 25,07, both down
			'5a': { vat: 449 }, // 396 + 18 + 0 + 10 + 25
			'5b': { vat: 246 }, // € 245,15 up
			total: 203 // 449 − 246: to pay
		});
	});

	it('gives a negative total when VAT comes back', () => {
		// Nothing sold, € 37,45 VAT on costs: € 38 back.
		const result = vatReturn(
			[],
			[{ vat: 'dutch', base: 17_833, vatAmount: 3745, deductibleVat: 3745 }]
		);
		expect(result['5a']).toEqual({ vat: 0 });
		expect(result['5b']).toEqual({ vat: 38 });
		expect(result.total).toBe(-38);
	});

	it('puts VAT that is reversed to you inside the Netherlands in box 2a', () => {
		// A subcontractor's invoice of € 1.000,00 with "btw verlegd": 21% = € 210,00.
		const result = vatReturn(
			[],
			[{ vat: 'reverse', base: 100_000, vatAmount: 21_000, deductibleVat: 21_000 }]
		);
		expect(result['2a']).toEqual({ base: 1000, vat: 210 });
		expect(result['5a']).toEqual({ vat: 210 });
		expect(result['5b']).toEqual({ vat: 210 });
		expect(result.total).toBe(0);
	});

	it('leaves sales without VAT out: the small-business scheme and exempt businesses', () => {
		const result = vatReturn([{ vat: 'none', base: 50_000, vatAmount: 0 }], []);
		expect(result['1a']).toEqual({ base: 0, vat: 0 });
		expect(result['1e']).toEqual({ base: 0 });
		expect(result.total).toBe(0);
	});

	it('still has such a business pay the VAT that is reversed to it', () => {
		// Under the small-business scheme VAT cannot be deducted, so the € 25,07 on
		// software from another EU country is owed: an occasional return of € 25.
		const result = vatReturn(
			[{ vat: 'none', base: 50_000, vatAmount: 0 }],
			[
				{ vat: 'eu', base: 11_940, vatAmount: 2507, deductibleVat: 0 },
				{ vat: 'dutch', base: 100_000, vatAmount: 21_000, deductibleVat: 0 }
			]
		);
		expect(result['4b']).toEqual({ base: 119, vat: 25 });
		expect(result['5b']).toEqual({ vat: 0 });
		expect(result.total).toBe(25);
	});

	it('ignores purchases without VAT', () => {
		expect(vatReturn([], [{ vat: 'none', base: 5000, vatAmount: 0, deductibleVat: 0 }]).total).toBe(
			0
		);
	});

	it('rounds negative amounts in your favour too', () => {
		// A quarter with only a credit note: € 637,50 and € 133,88 less.
		const credit = vatReturn([{ vat: 'high', base: -63_750, vatAmount: -13_388 }], []);
		expect(credit['1a']).toEqual({ base: -638, vat: -134 });
		expect(credit.total).toBe(-134);
		// A supplier takes back € 10,50 VAT: € 10 less to deduct, not € 11.
		const refund = vatReturn(
			[],
			[{ vat: 'dutch', base: -5000, vatAmount: -1050, deductibleVat: -1050 }]
		);
		expect(refund['5b']).toEqual({ vat: -10 });
		expect(refund.total).toBe(10);
	});

	it('deducts only the part of the VAT that may be deducted', () => {
		// A phone of € 100,00 + € 21,00 VAT, used for the business half of the time:
		// 50% of € 21,00 = € 10,50 to deduct.
		const phone: Purchase = { vat: 'dutch', base: 10_000, vatAmount: 2100, deductibleVat: 1050 };
		expect(sumBoxes([], [phone])['5b']).toEqual({ vat: 1050 });
		// The same from an EU business: all of the VAT is owed, half of it is deducted.
		const sums = sumBoxes([], [{ ...phone, vat: 'eu' }]);
		expect(sums['4b']).toEqual({ base: 10_000, vat: 2100 });
		expect(sums['5b']).toEqual({ vat: 1050 });
		// The supplier takes the phone back.
		const back: Purchase = { vat: 'dutch', base: -10_000, vatAmount: -2100, deductibleVat: -1050 };
		expect(sumBoxes([], [phone, back])['5b']).toEqual({ vat: 0 });
	});

	it('refuses deductible VAT on a purchase without Dutch VAT', () => {
		// A hotel abroad with € 21,00 of foreign VAT: that is not for the Dutch return.
		const hotel: Purchase = { vat: 'none', base: 10_000, vatAmount: 2100, deductibleVat: 0 };
		expect(sumBoxes([], [hotel])['5b']).toEqual({ vat: 0 });
		expect(() => sumBoxes([], [{ ...hotel, deductibleVat: 2100 }])).toThrow(RangeError);
	});

	it('refuses deductible VAT that is not a part of the VAT', () => {
		for (const [vatAmount, deductibleVat] of [
			[2100, 2101],
			[2100, -1],
			[-2100, -2101],
			[-2100, 1],
			[0, 1]
		] as const) {
			expect(
				() => sumBoxes([], [{ vat: 'dutch', base: 10_000, vatAmount, deductibleVat }]),
				`${deductibleVat} of ${vatAmount}`
			).toThrow(RangeError);
		}
	});

	it('refuses amounts that are not whole cents', () => {
		const sale: Sale = { vat: 'high', base: 10_000, vatAmount: 2100 };
		const purchase: Purchase = { vat: 'dutch', base: 10_000, vatAmount: 2100, deductibleVat: 2100 };
		for (const wrong of [0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
			expect(() => sumBoxes([{ ...sale, base: wrong }], [])).toThrow(RangeError);
			expect(() => sumBoxes([{ ...sale, vatAmount: wrong }], [])).toThrow(RangeError);
			expect(() => sumBoxes([], [{ ...purchase, base: wrong }])).toThrow(RangeError);
			expect(() => sumBoxes([], [{ ...purchase, vatAmount: wrong }])).toThrow(RangeError);
			expect(() => sumBoxes([], [{ ...purchase, deductibleVat: wrong }])).toThrow(RangeError);
		}
	});

	it('refuses VAT on a sale of a kind that charges none', () => {
		for (const vat of ['zero', 'reverse-high', 'reverse-low', 'none'] as const) {
			expect(() => sumBoxes([{ vat, base: 10_000, vatAmount: 2100 }], []), vat).toThrow(RangeError);
		}
	});

	it('rounds reversed VAT in your favour twice, which can leave one euro', () => {
		// € 119,40 from an EU business: € 25,07 owed becomes € 25 in 4b, and the same € 25,07
		// deducted becomes € 26 in 5b. 25 − 26 = −1. Allowed: every amount may be rounded in
		// your favour.
		const result = vatReturn(
			[],
			[{ vat: 'eu', base: 11_940, vatAmount: 2507, deductibleVat: 2507 }]
		);
		expect(result['4b']).toEqual({ base: 119, vat: 25 });
		expect(result['5a']).toEqual({ vat: 25 });
		expect(result['5b']).toEqual({ vat: 26 });
		expect(result.total).toBe(-1);
	});

	it('leaves amounts in whole euros as they are', () => {
		const sums = sumBoxes([{ vat: 'high', base: 100_000, vatAmount: 21_000 }], []);
		expect(roundForReturn(sums)['1a']).toEqual({ base: 1000, vat: 210 });
	});
});

describe('saleVatDate', () => {
	it('is the invoice date when the invoice is on time', () => {
		expect(saleVatDate('2027-06-10', '2027-06-10')).toBe('2027-06-10');
		// Up to and including the 15th of the next month: "uiterlijk op de 15e dag".
		expect(saleVatDate('2027-07-15', '2027-06-10')).toBe('2027-07-15');
	});

	it('is the 15th of the month after the delivery when the invoice is later', () => {
		expect(saleVatDate('2027-07-16', '2027-06-10')).toBe('2027-07-15');
		expect(saleVatDate('2027-07-16', '2027-06-30')).toBe('2027-07-15');
		// Invoiced in the fourth quarter, but it belongs to the third.
		const date = saleVatDate('2027-10-05', '2027-06-10');
		expect(date).toBe('2027-07-15');
		expect(quarterOf(date)).toEqual({ year: 2027, quarter: 3 });
	});

	it('goes on into the next year', () => {
		expect(saleVatDate('2027-02-01', '2026-12-20')).toBe('2027-01-15');
		expect(saleVatDate('2027-01-10', '2026-12-20')).toBe('2027-01-10');
	});

	it('is the invoice date when the invoice comes before the delivery', () => {
		expect(saleVatDate('2027-03-20', '2027-06-10')).toBe('2027-03-20');
	});

	it('refuses what is not a date', () => {
		expect(() => saleVatDate('2027-02-30', '2027-02-10')).toThrow(RangeError);
		expect(() => saleVatDate('2027-02-10', '2027-02-30')).toThrow(RangeError);
		expect(() => saleVatDate('', '2027-02-10')).toThrow(RangeError);
	});
});

describe('quarters', () => {
	it('finds the quarter of a date', () => {
		expect(quarterOf('2026-01-01')).toEqual({ year: 2026, quarter: 1 });
		expect(quarterOf('2026-03-31')).toEqual({ year: 2026, quarter: 1 });
		expect(quarterOf('2026-04-01')).toEqual({ year: 2026, quarter: 2 });
		expect(quarterOf('2026-09-30')).toEqual({ year: 2026, quarter: 3 });
		expect(quarterOf('2026-12-31')).toEqual({ year: 2026, quarter: 4 });
	});

	it('refuses what is not a date', () => {
		for (const input of ['2026-13-01', '2026-02-30', '2026-1-1', '31-12-2026', '']) {
			expect(() => quarterOf(input), input).toThrow(RangeError);
		}
	});

	it('gives the first and last day of a quarter', () => {
		expect(quarterDates(2026, 1)).toEqual({ from: '2026-01-01', to: '2026-03-31' });
		expect(quarterDates(2026, 2)).toEqual({ from: '2026-04-01', to: '2026-06-30' });
		expect(quarterDates(2026, 3)).toEqual({ from: '2026-07-01', to: '2026-09-30' });
		expect(quarterDates(2026, 4)).toEqual({ from: '2026-10-01', to: '2026-12-31' });
	});

	it('gives the last day for filing and paying, as the Belastingdienst lists them', () => {
		expect(vatReturnDueDate(2026, 4)).toBe('2027-01-31');
		expect(vatReturnDueDate(2027, 1)).toBe('2027-04-30');
		expect(vatReturnDueDate(2027, 2)).toBe('2027-07-31');
		expect(vatReturnDueDate(2027, 3)).toBe('2027-10-31');
		expect(vatReturnDueDate(2027, 4)).toBe('2028-01-31');
	});
});
