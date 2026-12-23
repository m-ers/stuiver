import { describe, expect, it } from 'vitest';
import { formatQuantity, parseQuantity } from './quantity.ts';

describe('parseQuantity', () => {
	it('reads whole numbers and numbers with a comma', () => {
		expect(parseQuantity('2')).toBe(200);
		expect(parseQuantity('7,5')).toBe(750);
		expect(parseQuantity('0,25')).toBe(25);
		expect(parseQuantity(' 12 ')).toBe(1200);
		expect(parseQuantity('0')).toBe(0);
	});

	it('reads a point as a decimal point before one or two digits, otherwise as thousands', () => {
		expect(parseQuantity('1.5')).toBe(150);
		expect(parseQuantity('1.50')).toBe(150);
		expect(parseQuantity('0.5')).toBe(50);
		expect(parseQuantity('1.500')).toBe(150_000);
		expect(parseQuantity('1.500,5')).toBe(150_050);
	});

	it('reads negative numbers, for a line that takes something off', () => {
		expect(parseQuantity('-1')).toBe(-100);
		expect(parseQuantity('\u22122,5')).toBe(-250);
		expect(Object.is(parseQuantity('-0'), 0)).toBe(true);
	});

	it('refuses what is not a number with at most two decimals', () => {
		for (const input of [
			'',
			'twee',
			'1,234',
			'1,2,3',
			'1e3',
			'--1',
			'1.5.5',
			'12,',
			',5',
			'1 uur',
			'0.125',
			'0.230',
			'012.345',
			'1 5',
			'1 500',
			'- 1'
		]) {
			expect(parseQuantity(input), input).toBeNull();
		}
		expect(parseQuantity('1000000')).toBeNull();
		expect(parseQuantity('1.000.000')).toBeNull();
	});
});

describe('formatQuantity', () => {
	it('leaves out zeros that say nothing', () => {
		expect(formatQuantity(200, 'nl-NL')).toBe('2');
		expect(formatQuantity(750, 'nl-NL')).toBe('7,5');
		expect(formatQuantity(25, 'nl-NL')).toBe('0,25');
		expect(formatQuantity(150_050, 'nl-NL')).toBe('1.500,5');
		expect(formatQuantity(-250, 'nl-NL')).toBe('-2,5');
	});

	it('gives back what parseQuantity can read', () => {
		for (const quantity of [0, 1, 99, 100, 12_345, 150_050, -250, 99_999_999]) {
			expect(parseQuantity(formatQuantity(quantity, 'nl-NL')), String(quantity)).toBe(quantity);
		}
	});
});
