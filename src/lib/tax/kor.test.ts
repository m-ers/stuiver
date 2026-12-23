import { describe, expect, it } from 'vitest';
import { korMeter, korSaleExceedsLimit } from './kor.ts';
import { rulesFor } from './rules/index.ts';

const rules = rulesFor(2026);

describe('korSaleExceedsLimit', () => {
	it('follows the example of the Belastingdienst', () => {
		// "Op 15 september 2024 is uw omzet € 19.750. Een dag later krijgt u een voorschot
		// van € 500 voor een nieuwe opdracht. Uw omzet voor 2024 komt nu boven de € 20.000,
		// waardoor de vrijstelling vervalt."
		expect(korSaleExceedsLimit(1_975_000, 50_000, rules)).toBe(true);
	});

	it('allows turnover up to and including the limit', () => {
		expect(korSaleExceedsLimit(1_975_000, 25_000, rules)).toBe(false); // exactly € 20.000,00
		expect(korSaleExceedsLimit(1_975_000, 25_001, rules)).toBe(true); // € 20.000,01
		expect(korSaleExceedsLimit(0, 2_000_000, rules)).toBe(false);
		expect(korSaleExceedsLimit(0, 2_000_001, rules)).toBe(true);
	});

	it('looks at the turnover after the sale', () => {
		// € 19.900,00 + € 100,00 = exactly € 20.000,00
		expect(korSaleExceedsLimit(1_990_000, 10_000, rules)).toBe(false);
		// € 19.900,00 + € 100,01 = € 20.000,01
		expect(korSaleExceedsLimit(1_990_000, 10_001, rules)).toBe(true);
	});

	it('never says that a credit note or a sale of nothing passes the limit', () => {
		expect(korSaleExceedsLimit(2_000_000, -10_000, rules)).toBe(false);
		// € 20.500,00 − € 100,00 is still over the limit, but not because of the credit note.
		expect(korSaleExceedsLimit(2_050_000, -10_000, rules)).toBe(false);
		expect(korSaleExceedsLimit(2_050_000, 0, rules)).toBe(false);
	});
});

describe('korMeter', () => {
	it('shows how much room is left this year', () => {
		expect(korMeter(1_975_000, rules)).toEqual({
			turnover: 1_975_000,
			limit: 2_000_000,
			remaining: 25_000,
			exceeded: false
		});
		expect(korMeter(0, rules).remaining).toBe(2_000_000);
	});

	it('is full at the limit and over it one cent later', () => {
		expect(korMeter(2_000_000, rules)).toMatchObject({ remaining: 0, exceeded: false });
		expect(korMeter(2_000_001, rules)).toMatchObject({ remaining: 0, exceeded: true });
		expect(korMeter(2_025_000, rules)).toMatchObject({ remaining: 0, exceeded: true });
	});
});
