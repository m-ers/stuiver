import { describe, expect, it } from 'vitest';
import { returnPath } from './params.ts';

const from = (back: string) =>
	returnPath(new URL(`http://stuiver.test/settings/company?back=${encodeURIComponent(back)}`));

describe('returnPath', () => {
	it('accepts the screen of an invoice', () => {
		expect(from('/invoices/12')).toBe('/invoices/12');
	});

	it('refuses everything else', () => {
		for (const back of [
			'',
			'https://example.com/invoices/1',
			'//example.com',
			'/\\example.com',
			'/invoices/1/../../login',
			'/invoices/1\n',
			'/invoices/0',
			'/settings'
		]) {
			expect(from(back), back).toBeNull();
		}
		expect(returnPath(new URL('http://stuiver.test/settings/company'))).toBeNull();
	});
});
