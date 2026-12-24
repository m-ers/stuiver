import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readTheme, themeColors } from './theme.ts';

describe('appearance', () => {
	it('follows the device unless light or dark was chosen', () => {
		expect([readTheme(undefined), readTheme('x'), readTheme('dark')]).toEqual([
			'auto',
			'auto',
			'dark'
		]);
		expect(themeColors('light').dark).toBe(themeColors('light').light);
		expect(themeColors('auto').dark).not.toBe(themeColors('auto').light);
	});

	it('has the same dark colours for a chosen dark as for a dark device', () => {
		const css = readFileSync(new URL('../app.css', import.meta.url), 'utf8');
		const values = (start: string) => {
			const from = css.indexOf(start);
			expect(from, start).toBeGreaterThan(-1);
			return css
				.slice(from + start.length, css.indexOf('}', css.indexOf('--chart-costs', from)))
				.split('\n')
				.map((line) => line.trim())
				.filter(Boolean);
		};
		expect(values(":root[data-theme='dark'] {")).toEqual(
			values(":root:not([data-theme='light']) {")
		);
	});
});
