import type { Texts } from './i18n/index.ts';

/**
 * Checks for the things people type into forms. Every check returns either the tidied
 * value or a message that says what to change, in the language of the given texts. An
 * empty value is passed through as empty: whether a field is required is decided by the
 * form, not here.
 */
export type Checked = { ok: true; value: string } | { ok: false; error: string };

const ok = (value: string): Checked => ({ ok: true, value });
const problem = (error: string): Checked => ({ ok: false, error });

/** The name Stuiver addresses you by. Unlike the other checks, this one is required. */
export function checkName(input: string, t: Texts): Checked {
	const value = input.trim().replace(/\s+/g, ' ');
	if (value === '') return problem(t.account.nameMissing);
	if (value.length > 60) return problem(t.invalid.tooLong(60));
	return ok(value);
}

/** KvK number: eight digits. */
export function checkKvk(input: string, t: Texts): Checked {
	const value = input.replace(/[\s.]/g, '');
	if (value === '') return ok('');
	if (!/^\d{8}$/.test(value)) return problem(t.invalid.kvk);
	return ok(value);
}

/**
 * Dutch VAT identification number: NL, nine digits, B, two digits.
 * Only the shape is checked. The Belastingdienst does not publish the check-digit rule.
 */
export function checkVatId(input: string, t: Texts): Checked {
	const value = input.replace(/[\s.]/g, '').toUpperCase();
	if (value === '') return ok('');
	if (!/^NL\d{9}B\d{2}$/.test(value)) return problem(t.invalid.vatId);
	return ok(value);
}

/** IBAN from any country, checked with the standard mod-97 test. Stored without spaces. */
export function checkIban(input: string, t: Texts): Checked {
	const value = input.replace(/\s/g, '').toUpperCase();
	if (value === '') return ok('');
	const message = t.invalid.iban;
	if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(value)) return problem(message);
	if (value.startsWith('NL') && value.length !== 18) return problem(message);
	// Move the first four characters to the end and read letters as numbers (A=10 … Z=35).
	const rearranged = value.slice(4) + value.slice(0, 4);
	let remainder = 0;
	for (const char of rearranged) {
		const digits = char >= 'A' ? String(char.charCodeAt(0) - 55) : char;
		for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
	}
	return remainder === 1 ? ok(value) : problem(message);
}

/** Shows an IBAN the way banks print it: in groups of four. */
export function formatIban(iban: string): string {
	return iban.replace(/\s/g, '').replace(/(.{4})(?=.)/g, '$1 ');
}

/** Dutch postcode, tidied to "1234 AB". */
export function checkPostcode(input: string, t: Texts): Checked {
	const value = input.replace(/\s/g, '').toUpperCase();
	if (value === '') return ok('');
	if (!/^[1-9]\d{3}[A-Z]{2}$/.test(value)) return problem(t.invalid.postcode);
	return ok(`${value.slice(0, 4)} ${value.slice(4)}`);
}

export function checkEmail(input: string, t: Texts): Checked {
	const value = input.trim();
	if (value === '') return ok('');
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return problem(t.invalid.email);
	return ok(value);
}

/** A whole number of days within the given range. */
export function checkDays(input: string, min: number, max: number, t: Texts): Checked {
	const value = input.trim();
	if (!/^\d{1,3}$/.test(value) || Number(value) < min || Number(value) > max) {
		return problem(t.invalid.days(min, max));
	}
	return ok(String(Number(value)));
}
