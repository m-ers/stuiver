import { describe, expect, it } from 'vitest';
import {
	ALWAYS,
	costScheme,
	nearestQuarterStart,
	schemeOn,
	standardWithin,
	type SchemeChange
} from './vat-scheme.ts';

// Under the small-business scheme from 2027, and VAT again from 15 May 2027.
const history: SchemeChange[] = [
	{ since: ALWAYS, scheme: 'standard' },
	{ since: '2027-01-01', scheme: 'kor' },
	{ since: '2027-05-15', scheme: 'standard' }
];

describe('the VAT scheme of a date', () => {
	it('changes on the day itself', () => {
		expect(schemeOn(history, '2026-12-31')).toBe('standard');
		expect(schemeOn(history, '2027-01-01')).toBe('kor');
		expect(schemeOn(history, '2027-05-14')).toBe('kor');
		expect(schemeOn(history, '2027-05-15')).toBe('standard');
		expect(schemeOn([], '2027-05-15')).toBe('standard');
	});

	it('tells whether VAT was charged somewhere in a period', () => {
		expect(standardWithin(history, '2027-01-01', '2027-03-31')).toBe(false);
		expect(standardWithin(history, '2027-04-01', '2027-06-30')).toBe(true);
		expect(standardWithin(history, '2026-10-01', '2026-12-31')).toBe(true);
	});

	it('keeps what a saved cost was saved with, until its date moves to another scheme', () => {
		const saved = { date: '2027-02-10', scheme: 'standard' as const };
		expect(costScheme(history, '2027-02-11', saved)).toBe('standard');
		expect(costScheme(history, '2026-12-11', saved)).toBe('standard');
		expect(costScheme(history, '2027-02-11')).toBe('kor');
		const old = { date: '2026-12-10', scheme: 'standard' as const };
		expect(costScheme(history, '2027-02-11', old)).toBe('kor');
	});

	it('offers the start of the nearest quarter', () => {
		expect(nearestQuarterStart('2026-12-23')).toBe('2027-01-01');
		expect(nearestQuarterStart('2027-01-10')).toBe('2027-01-01');
		expect(nearestQuarterStart('2027-05-02')).toBe('2027-04-01');
		expect(nearestQuarterStart('2027-06-25')).toBe('2027-07-01');
	});
});
