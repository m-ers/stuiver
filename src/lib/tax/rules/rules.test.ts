import { describe, expect, it } from 'vitest';
import { hasRules, RULE_YEARS, rulesFor } from './index.ts';
import type { Source } from './types.ts';

describe('tax rules per year', () => {
	it('holds the figures of 2026', () => {
		const rules = rulesFor(2026);
		expect(rules.status).toBe('final');
		expect(rules.vatRates).toEqual({ high: 21, low: 9 });
		expect(rules.korTurnoverLimit).toBe(2_000_000); // € 20.000
		expect(rules.vatCorrectionLimit).toBe(100_000); // € 1.000
		// € 450 and 20%; to be checked at the source.
		expect(rules.depreciation).toEqual({ threshold: 45_000, maxRateBasisPoints: 2000 });
		expect(rules.profit).toEqual({
			smeExemptionBasisPoints: 1270, // 12,7%
			selfEmployedDeduction: 120_000, // € 1.200
			hoursCriterion: 1225
		});
	});

	it('holds 2027 as provisional, without the figures that are not published yet', () => {
		const rules = rulesFor(2027);
		expect(rules.status).toBe('provisional');
		expect(rules.vatRates).toEqual({ high: 21, low: 9 });
		expect(rules.korTurnoverLimit).toBe(2_000_000);
		expect(rules.profit).toBeNull();
		expect(rules.sources.profit).toBeNull();
	});

	it('refuses a year without rules instead of guessing', () => {
		expect(hasRules(2026)).toBe(true);
		expect(hasRules(2025)).toBe(false);
		expect(hasRules(2028)).toBe(false);
		expect(() => rulesFor(2025)).toThrow('No tax rules for the year 2025');
		expect(() => rulesFor(2028)).toThrow(RangeError);
	});

	it('names the official source of every figure', () => {
		const check = (source: Source) => {
			expect(source.title).not.toBe('');
			expect(source.url).toMatch(/^https:\/\/(www|download)\.belastingdienst\.nl\//);
			expect(source.read).toMatch(/^\d{4}-\d{2}-\d{2}$/);
			expect(source.quote).not.toBe('');
		};
		for (const year of RULE_YEARS) {
			const { sources, profit } = rulesFor(year);
			expect(rulesFor(year).year).toBe(year);
			check(sources.vatRates);
			check(sources.korTurnoverLimit);
			check(sources.vatCorrectionLimit);
			for (const source of sources.depreciation) expect(source.url).toMatch(/^https:/);
			expect(sources.profit === null).toBe(profit === null);
			if (sources.profit) Object.values(sources.profit).forEach(check);
		}
	});
});
