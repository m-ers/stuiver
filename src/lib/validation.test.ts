import { describe, expect, it } from 'vitest';
import { nl } from './i18n/nl.ts';
import {
	checkDays,
	checkEmail,
	checkName,
	checkIban,
	checkKvk,
	checkPostcode,
	checkVatId,
	formatIban
} from './validation.ts';

describe('checkKvk', () => {
	it('accepts eight digits, with or without spaces', () => {
		expect(checkKvk('12345678', nl)).toEqual({ ok: true, value: '12345678' });
		expect(checkKvk(' 1234 5678 ', nl)).toEqual({ ok: true, value: '12345678' });
	});
	it('rejects anything else', () => {
		expect(checkKvk('1234567', nl).ok).toBe(false);
		expect(checkKvk('123456789', nl).ok).toBe(false);
		expect(checkKvk('1234567a', nl).ok).toBe(false);
	});
	it('passes an empty value through', () => {
		expect(checkKvk('  ', nl)).toEqual({ ok: true, value: '' });
	});
});

describe('checkVatId', () => {
	it('accepts the Dutch shape and tidies it', () => {
		expect(checkVatId('nl001234567b01', nl)).toEqual({ ok: true, value: 'NL001234567B01' });
		expect(checkVatId('NL 0012.34.567 B01', nl)).toEqual({ ok: true, value: 'NL001234567B01' });
	});
	it('rejects other shapes', () => {
		expect(checkVatId('001234567B01', nl).ok).toBe(false);
		expect(checkVatId('NL001234567A01', nl).ok).toBe(false);
		expect(checkVatId('NL00123456B01', nl).ok).toBe(false);
		expect(checkVatId('DE123456789', nl).ok).toBe(false);
	});
});

describe('checkIban', () => {
	it('accepts valid IBANs from several countries', () => {
		expect(checkIban('NL91 ABNA 0417 1643 00', nl)).toEqual({
			ok: true,
			value: 'NL91ABNA0417164300'
		});
		expect(checkIban('nl91abna0417164300', nl).ok).toBe(true);
		expect(checkIban('BE68 5390 0754 7034', nl).ok).toBe(true);
		expect(checkIban('DE89 3704 0044 0532 0130 00', nl).ok).toBe(true);
		expect(checkIban('GB82 WEST 1234 5698 7654 32', nl).ok).toBe(true);
	});
	it('rejects a single mistyped digit', () => {
		expect(checkIban('NL91 ABNA 0417 1643 01', nl).ok).toBe(false);
		expect(checkIban('NL92 ABNA 0417 1643 00', nl).ok).toBe(false);
	});
	it('rejects two swapped characters', () => {
		expect(checkIban('NL91 ABNA 0417 1634 00', nl).ok).toBe(false);
	});
	it('rejects a Dutch IBAN of the wrong length', () => {
		expect(checkIban('NL91 ABNA 0417 1643', nl).ok).toBe(false);
	});
	it('rejects text that is no IBAN at all', () => {
		expect(checkIban('rekening 12345', nl).ok).toBe(false);
	});
});

describe('formatIban', () => {
	it('groups by four', () => {
		expect(formatIban('NL91ABNA0417164300')).toBe('NL91 ABNA 0417 1643 00');
	});
	it('regroups what someone typed with their own spacing', () => {
		expect(formatIban('NL00 ABNA 0000 0000 00')).toBe('NL00 ABNA 0000 0000 00');
		expect(formatIban('nl91abna 04171643 00')).toBe('nl91 abna 0417 1643 00');
	});
});

describe('checkPostcode', () => {
	it('tidies to four digits, a space and two capitals', () => {
		expect(checkPostcode('1234ab', nl)).toEqual({ ok: true, value: '1234 AB' });
		expect(checkPostcode(' 1234  AB ', nl)).toEqual({ ok: true, value: '1234 AB' });
	});
	it('rejects postcodes that cannot exist', () => {
		expect(checkPostcode('0234 AB', nl).ok).toBe(false);
		expect(checkPostcode('1234 A', nl).ok).toBe(false);
		expect(checkPostcode('12345', nl).ok).toBe(false);
	});
});

describe('checkName', () => {
	it('tidies the spaces around and inside a name', () => {
		expect(checkName('  Sam ', nl)).toEqual({ ok: true, value: 'Sam' });
		expect(checkName('Anne  Marie', nl)).toEqual({ ok: true, value: 'Anne Marie' });
	});

	it('is required and has a sensible maximum length', () => {
		expect(checkName('   ', nl)).toEqual({ ok: false, error: 'Vul je naam in.' });
		expect(checkName('x'.repeat(61), nl)).toEqual({
			ok: false,
			error: 'Gebruik maximaal 60 tekens.'
		});
	});
});

describe('checkEmail', () => {
	it('accepts an ordinary address', () => {
		expect(checkEmail(' naam@voorbeeld.nl ', nl)).toEqual({ ok: true, value: 'naam@voorbeeld.nl' });
	});
	it('rejects an address without a domain', () => {
		expect(checkEmail('naam@voorbeeld', nl).ok).toBe(false);
		expect(checkEmail('naam voorbeeld.nl', nl).ok).toBe(false);
	});
});

describe('checkDays', () => {
	it('accepts whole days within the range', () => {
		expect(checkDays('14', 0, 90, nl)).toEqual({ ok: true, value: '14' });
		expect(checkDays('0', 0, 90, nl)).toEqual({ ok: true, value: '0' });
		expect(checkDays('090', 0, 90, nl)).toEqual({ ok: true, value: '90' });
	});
	it('rejects values outside the range and non-numbers', () => {
		expect(checkDays('91', 0, 90, nl).ok).toBe(false);
		expect(checkDays('-1', 0, 90, nl).ok).toBe(false);
		expect(checkDays('1,5', 0, 90, nl).ok).toBe(false);
		expect(checkDays('', 0, 90, nl).ok).toBe(false);
	});
});
