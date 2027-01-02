import { describe, expect, it } from 'vitest';
import {
	addDays,
	formatDate,
	formatDateInput,
	formatDateShort,
	formatMoment,
	isIsoDate,
	latestWhenPast,
	parseDateInput,
	todayInTheNetherlands,
	yearMeant,
	yearOf,
	daysBetween
} from './dates.ts';

describe('isIsoDate', () => {
	it('accepts dates that exist', () => {
		expect(isIsoDate('2027-01-31')).toBe(true);
		expect(isIsoDate('2028-02-29')).toBe(true); // 2028 is a leap year
	});

	it('refuses dates that do not exist and other notations', () => {
		for (const input of ['2027-02-29', '2027-13-01', '2027-00-10', '2027-1-5', '31-01-2027']) {
			expect(isIsoDate(input), input).toBe(false);
		}
		expect(isIsoDate('2027-01-31T10:00')).toBe(false);
		expect(isIsoDate('')).toBe(false);
		expect(isIsoDate(null)).toBe(false);
		expect(isIsoDate(20270131)).toBe(false);
	});
});

describe('todayInTheNetherlands', () => {
	it('follows the Dutch clock, not the server clock', () => {
		// 23:30 UTC on New Year's Eve is already 00:30 on 1 January in the Netherlands.
		expect(todayInTheNetherlands(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
		expect(todayInTheNetherlands(new Date('2026-12-31T22:30:00Z'))).toBe('2026-12-31');
		// In summer the Netherlands is two hours ahead of UTC.
		expect(todayInTheNetherlands(new Date('2027-06-30T22:30:00Z'))).toBe('2027-07-01');
	});
});

describe('addDays', () => {
	it('counts on over the end of a month and a year', () => {
		expect(addDays('2027-01-04', 14)).toBe('2027-01-18');
		expect(addDays('2026-12-23', 14)).toBe('2027-01-06');
		expect(addDays('2028-02-15', 14)).toBe('2028-02-29');
		expect(addDays('2027-02-15', 14)).toBe('2027-03-01');
		expect(addDays('2027-03-01', 0)).toBe('2027-03-01');
	});

	it('is not thrown off by the change to summer time', () => {
		// The clocks go forward on 28 March 2027.
		expect(addDays('2027-03-27', 2)).toBe('2027-03-29');
	});

	it('refuses something that is not a date', () => {
		expect(() => addDays('2027-02-30', 1)).toThrow(RangeError);
	});
});

describe('yearOf', () => {
	it('gives the year of a date', () => {
		expect(yearOf('2026-12-31')).toBe(2026);
		expect(yearOf('2027-01-01')).toBe(2027);
	});
});

describe('writing dates', () => {
	it('writes a date in full for documents', () => {
		expect(formatDate('2027-01-03', 'nl-NL')).toBe('3 januari 2027');
		expect(formatDate('2026-12-31', 'nl-NL')).toBe('31 december 2026');
	});

	it('writes a short date for lists', () => {
		expect(formatDateShort('2027-01-03', 'nl-NL')).toBe('3 jan 2027');
		expect(formatDateShort('2027-05-31', 'nl-NL')).toBe('31 mei 2027');
	});

	it('writes a moment with the time in the Netherlands', () => {
		const moment = new Date('2027-01-03T23:05:00Z');
		expect(formatMoment(moment, 'nl-NL')).toBe('4 januari 2027 om 00:05');
	});
});

describe('typed dates', () => {
	it('writes a date as day, month, year', () => {
		expect(formatDateInput('2027-01-31')).toBe('31-01-2027');
	});

	it('reads the ways people type a date', () => {
		for (const text of [
			'31-01-2027',
			'31-1-2027',
			'31/01/2027',
			'31.1.27',
			'31 1 2027',
			'31012027',
			'310127'
		])
			expect(parseDateInput(text, '2026-12-23')).toBe('2027-01-31');
		expect(parseDateInput(' 2027-01-31 ', '2026-12-23')).toBe('2027-01-31');
	});

	it('takes the year of today when none is typed', () => {
		for (const text of ['3-2', '03/02', '0302'])
			expect(parseDateInput(text, '2026-12-23')).toBe('2026-02-03');
	});

	it('takes the year before when the date would lie too far ahead for the field', () => {
		for (const text of ['28-12', '28.12', '2812']) {
			expect(parseDateInput(text, '2027-01-02', '2027-01-02')).toBe('2026-12-28');
			expect(parseDateInput(text, '2027-01-02')).toBe('2027-12-28');
		}
		// A year that was typed stays, also when it is refused later on.
		for (const text of ['28-12-2027', '28-12-27', '281227'])
			expect(parseDateInput(text, '2027-01-02', '2027-01-02')).toBe('2027-12-28');
	});

	it('knows 29 February only in a leap year', () => {
		expect(parseDateInput('29-2', '2029-01-02', '2029-01-02')).toBe('2028-02-29');
		expect(parseDateInput('2902', '2028-03-01', '2028-03-01')).toBe('2028-02-29');
		expect(parseDateInput('29-2', '2027-03-01', '2027-03-01')).toBeNull();
		expect(parseDateInput('29-2', '2028-01-02', '2028-01-02')).toBeNull();
	});

	it('refuses what is not a date that exists', () => {
		for (const text of [
			'',
			'31-02-2027',
			'1-13-2027',
			'morgen',
			'2027',
			'31-01-20270',
			'112027',
			'3112027'
		])
			expect(parseDateInput(text, '2026-12-23')).toBeNull();
	});
});

describe('the year of a day and month typed without one', () => {
	it('is this year up to the last day that makes sense, and the year before after it', () => {
		// What lies behind us: up to today.
		expect(yearMeant('01-02', '2027-01-02', '2027-01-02')).toBe('2027');
		expect(yearMeant('01-03', '2027-01-02', '2027-01-02')).toBe('2026');
		expect(yearMeant('12-31', '2027-12-31', '2027-12-31')).toBe('2027');
		// What may lie ahead for a while.
		expect(yearMeant('03-15', '2027-01-02', '2027-07-04')).toBe('2027');
		expect(yearMeant('12-20', '2027-01-02', '2027-07-04')).toBe('2026');
		// The last day may lie in the next year; the date itself stays in this one.
		expect(yearMeant('01-03', '2026-12-23', '2027-06-24')).toBe('2026');
	});

	it('is this year for a day of the coming month in a field for the past, which refuses it', () => {
		const latest = latestWhenPast('2027-01-02');
		expect(yearMeant('01-03', '2027-01-02', latest)).toBe('2027');
		expect(yearMeant('02-02', '2027-01-02', latest)).toBe('2027');
		expect(yearMeant('02-03', '2027-01-02', latest)).toBe('2026');
		expect(yearMeant('12-28', '2027-01-02', latest)).toBe('2026');
		expect(yearMeant('12-31', '2027-01-01', latestWhenPast('2027-01-01'))).toBe('2026');
		// At the end of a year the coming month lies in the next one: January has been.
		expect(yearMeant('01-01', '2027-12-31', latestWhenPast('2027-12-31'))).toBe('2027');
	});

	it('is this year where every day makes sense', () => {
		expect(yearMeant('12-31', '2027-01-02')).toBe('2027');
	});
});

describe('daysBetween', () => {
	it('counts the days, also over a change of clock and a year', () => {
		expect(daysBetween('2026-12-23', '2027-01-31')).toBe(39);
		expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
		expect(daysBetween('2027-01-02', '2027-01-01')).toBe(-1);
	});
});
