import { describe, expect, it } from 'vitest';
import { partOfDay } from './greeting.ts';

describe('partOfDay', () => {
	it('follows the clock in the Netherlands, in winter time', () => {
		expect(partOfDay(new Date('2026-12-23T04:59:00Z'))).toBe('evening'); // 05:59
		expect(partOfDay(new Date('2026-12-23T05:00:00Z'))).toBe('morning'); // 06:00
		expect(partOfDay(new Date('2026-12-23T10:59:00Z'))).toBe('morning'); // 11:59
		expect(partOfDay(new Date('2026-12-23T11:00:00Z'))).toBe('afternoon'); // 12:00
		expect(partOfDay(new Date('2026-12-23T17:00:00Z'))).toBe('evening'); // 18:00
		expect(partOfDay(new Date('2026-12-23T23:30:00Z'))).toBe('evening'); // 00:30
	});

	it('follows the clock in the Netherlands, in summer time', () => {
		expect(partOfDay(new Date('2026-07-01T09:59:00Z'))).toBe('morning'); // 11:59
		expect(partOfDay(new Date('2026-07-01T10:00:00Z'))).toBe('afternoon'); // 12:00
		expect(partOfDay(new Date('2026-07-01T16:00:00Z'))).toBe('evening'); // 18:00
	});
});
