import { describe, expect, it } from 'vitest';
import { formatInvoiceNumber, nextInvoiceNumber, parseInvoiceNumber } from './invoice-number.ts';

describe('formatInvoiceNumber', () => {
	it('writes the year and a number of at least four digits', () => {
		expect(formatInvoiceNumber(2026, 1)).toBe('2026-0001');
		expect(formatInvoiceNumber(2026, 123)).toBe('2026-0123');
		expect(formatInvoiceNumber(2026, 9999)).toBe('2026-9999');
		expect(formatInvoiceNumber(2026, 10_000)).toBe('2026-10000');
	});

	it('refuses a number that cannot be an invoice number', () => {
		expect(() => formatInvoiceNumber(2026, 0)).toThrow(RangeError);
		expect(() => formatInvoiceNumber(2026, 1.5)).toThrow(RangeError);
		expect(() => formatInvoiceNumber(26, 1)).toThrow(RangeError);
		expect(formatInvoiceNumber(2026, 999_999_999)).toBe('2026-999999999');
		expect(() => formatInvoiceNumber(2026, 1_000_000_000)).toThrow(RangeError);
	});
});

describe('parseInvoiceNumber', () => {
	it('reads back what formatInvoiceNumber wrote', () => {
		expect(parseInvoiceNumber('2026-0012')).toEqual({ year: 2026, sequence: 12 });
		expect(parseInvoiceNumber('2026-10000')).toEqual({ year: 2026, sequence: 10_000 });
		expect(parseInvoiceNumber('2026-999999999')).toEqual({ year: 2026, sequence: 999_999_999 });
	});

	it('gives nothing for anything else', () => {
		for (const input of [
			'',
			'2026',
			'2026-12',
			'26-0001',
			'2026-0000',
			'F2026-0001',
			'2026-0001a',
			'2026-00012',
			'2026-1000000000'
		]) {
			expect(parseInvoiceNumber(input), input).toBeNull();
		}
	});
});

describe('nextInvoiceNumber', () => {
	it('starts every year at 0001', () => {
		expect(nextInvoiceNumber(2026, [])).toBe('2026-0001');
		expect(nextInvoiceNumber(2027, ['2026-0001', '2026-0002'])).toBe('2027-0001');
	});

	it('follows the highest number of that year, without a gap', () => {
		expect(nextInvoiceNumber(2026, ['2026-0001'])).toBe('2026-0002');
		expect(nextInvoiceNumber(2026, ['2026-0001', '2026-0002', '2026-0003'])).toBe('2026-0004');
		expect(nextInvoiceNumber(2026, ['2026-0009'])).toBe('2026-0010');
		expect(nextInvoiceNumber(2026, ['2026-9999'])).toBe('2026-10000');
	});

	it('does not depend on the order or on numbers of other years', () => {
		const used = ['2026-0003', '2027-0007', '2026-0001', '2025-0040', '2026-0002'];
		expect(nextInvoiceNumber(2026, used)).toBe('2026-0004');
		expect(nextInvoiceNumber(2027, used)).toBe('2027-0008');
	});

	it('refuses to go on when it cannot read a number that was used', () => {
		for (const input of ['2026-12', '20260013', '2026-0003 ', '']) {
			expect(() => nextInvoiceNumber(2026, ['2026-0001', input]), input).toThrow(RangeError);
		}
	});

	it('stops at the last number instead of writing one it cannot read back', () => {
		expect(() => nextInvoiceNumber(2026, ['2026-999999999'])).toThrow(RangeError);
	});

	it('never hands out a number twice', () => {
		const used: string[] = [];
		for (let i = 0; i < 25; i++) used.push(nextInvoiceNumber(2026, used));
		expect(new Set(used).size).toBe(25);
		expect(used[0]).toBe('2026-0001');
		expect(used[24]).toBe('2026-0025');
	});
});
