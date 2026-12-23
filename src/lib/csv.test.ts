import { describe, expect, it } from 'vitest';
import { toCsv } from './csv.ts';

describe('CSV for a Dutch spreadsheet', () => {
	it('has a byte order mark, semicolons and CR LF', () => {
		expect(toCsv([['Naam', 'Bedrag'], ['Café René']])).toBe('\ufeffNaam;Bedrag\r\nCafé René\r\n');
	});

	it('writes amounts with a comma and without grouping', () => {
		const cells = [123456789, 1210, 5, 0, -5, -1210].map((cents) => ({ cents }));
		expect(toCsv([cells])).toBe('\ufeff1234567,89;12,10;0,05;0,00;-0,05;-12,10\r\n');
	});

	it('quotes what would break a row apart', () => {
		expect(toCsv([['a;b', 'zeg "ja"', 'een\ntwee', null, '']])).toBe(
			'\ufeff"a;b";"zeg ""ja""";"een\ntwee";;\r\n'
		);
	});

	it('keeps typed text from being run as a formula', () => {
		expect(toCsv([['=1+1', '+31 6', '-korting', '@som']])).toBe(
			"\ufeff'=1+1;'+31 6;'-korting;'@som\r\n"
		);
	});
});
