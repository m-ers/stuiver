import { describe, expect, it } from 'vitest';
import { formatMoney, parseMoney, roundHalfUp, turnSign } from './money.ts';

describe('roundHalfUp', () => {
	it('rounds the way the Belastingdienst describes for VAT amounts', () => {
		// "Dit betekent bijvoorbeeld dat u € 20,124 afrondt naar € 20,12 en € 20,125 naar
		// € 20,13." Here in tenths of a cent.
		expect(roundHalfUp(20_124, 10)).toBe(2012);
		expect(roundHalfUp(20_125, 10)).toBe(2013);
	});

	it('leaves whole numbers alone', () => {
		expect(roundHalfUp(700, 100)).toBe(7);
		expect(roundHalfUp(0, 100)).toBe(0);
	});

	it('mirrors negative amounts, so a full credit note is the opposite of its invoice', () => {
		expect(roundHalfUp(-20_124, 10)).toBe(-2012);
		expect(roundHalfUp(-20_125, 10)).toBe(-2013);
	});

	it('refuses anything but whole numbers and a zero divisor', () => {
		expect(() => roundHalfUp(1.5, 10)).toThrow(RangeError);
		expect(() => roundHalfUp(1, 0)).toThrow(RangeError);
		expect(() => roundHalfUp(Number.MAX_SAFE_INTEGER + 1, 10)).toThrow(RangeError);
	});
});

describe('parseMoney', () => {
	it('reads amounts the Dutch way, in whole cents', () => {
		expect(parseMoney('12,50')).toBe(1250);
		expect(parseMoney('12')).toBe(1200);
		expect(parseMoney('12,5')).toBe(1250);
		expect(parseMoney('0,05')).toBe(5);
		expect(parseMoney('1.234,56')).toBe(123_456);
		expect(parseMoney('1.234')).toBe(123_400);
		expect(parseMoney('1.234.567,89')).toBe(123_456_789);
		expect(parseMoney('0,5')).toBe(50);
	});

	it('reads a point before three digits as thousands', () => {
		expect(parseMoney('12.345')).toBe(1_234_500);
		expect(parseMoney('100.000')).toBe(10_000_000);
	});

	it('accepts a euro sign, spaces and a minus sign', () => {
		expect(parseMoney(' € 12,50 ')).toBe(1250);
		expect(parseMoney('€\u00a01.234,56')).toBe(123_456);
		expect(parseMoney('-12,50')).toBe(-1250);
		expect(parseMoney('€ -12,50')).toBe(-1250);
		expect(parseMoney('\u221212,50')).toBe(-1250);
		expect(parseMoney('-€ 12,50')).toBe(-1250);
		expect(parseMoney('- €\u00a012,50')).toBe(-1250);
		expect(parseMoney('€12,50')).toBe(1250);
		expect(Object.is(parseMoney('-0'), 0)).toBe(true);
	});

	it('accepts a point before the cents, as a phone set to English types it', () => {
		expect(parseMoney('12.50')).toBe(1250);
		expect(parseMoney('12.5')).toBe(1250);
		expect(parseMoney('0.5')).toBe(50);
		expect(parseMoney('0.05')).toBe(5);
	});

	it('gives nothing for what is not an amount', () => {
		for (const input of ['', ' ', 'abc', '12,345', '0,125', '1.23.45', '12,50,00', '1,234.56']) {
			expect(parseMoney(input), input).toBeNull();
		}
		// Reading these as thousands, or without the space or the euro sign inside them,
		// would make the amount 100 or 1000 times too large.
		for (const input of ['0.125', '0.230', '00.125', '012.345', '12 50', '1 234,56', '5€50']) {
			expect(parseMoney(input), input).toBeNull();
		}
		for (const input of ['-€ -12,50', '€€ 12', '12,50 €', '€', '-', '€ -']) {
			expect(parseMoney(input), input).toBeNull();
		}
		expect(parseMoney('12.3456')).toBeNull();
		expect(parseMoney('--12')).toBeNull();
		expect(parseMoney('12-')).toBeNull();
	});

	it('gives nothing for an amount too large to be a real one', () => {
		expect(parseMoney('999.999.999,99')).toBe(99_999_999_999);
		expect(parseMoney('1.000.000.000')).toBeNull();
	});
});

describe('turnSign', () => {
	it('puts a minus in front of what was typed, and takes it away again', () => {
		expect(turnSign('50,00')).toBe('-50,00');
		expect(turnSign('-50,00')).toBe('50,00');
		expect(turnSign(' \u2212 50')).toBe('50');
		expect(parseMoney(turnSign('1.250'))).toBe(-125_000);
	});

	it('starts an amount that is still to be typed', () => {
		expect(turnSign('')).toBe('-');
		expect(turnSign('-')).toBe('');
	});
});

describe('formatMoney', () => {
	// Between the euro sign and the amount stands a space that does not break the line.
	it('writes amounts the Dutch way', () => {
		expect(formatMoney(123_456, 'nl-NL')).toBe('€\u00a01.234,56');
		expect(formatMoney(5, 'nl-NL')).toBe('€\u00a00,05');
		expect(formatMoney(0, 'nl-NL')).toBe('€\u00a00,00');
		expect(formatMoney(-1250, 'nl-NL')).toBe('€\u00a0-12,50');
	});

	it('writes minus zero as zero', () => {
		expect(formatMoney(-0, 'nl-NL')).toBe('€\u00a00,00');
	});

	it('can be read back', () => {
		for (const cents of [0, 5, 1250, -1250, 123_456, 99_999_999_999]) {
			expect(parseMoney(formatMoney(cents, 'nl-NL'))).toBe(cents);
		}
	});

	it('refuses an amount that is not in whole cents', () => {
		expect(() => formatMoney(12.5, 'nl-NL')).toThrow(RangeError);
	});
});
