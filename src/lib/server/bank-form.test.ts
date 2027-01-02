import { describe, expect, it } from 'vitest';
import { choicesFrom } from './bank-form.ts';

describe('the ticks of several lines', () => {
	it('say per line what was on the screen, and nothing else is taken', () => {
		expect([...choicesFrom(['7=invoice:12', '8=recorded:5', '9=cost:3'])]).toEqual([
			[7, { kind: 'invoice', invoiceId: 12 }],
			[8, { kind: 'recorded', paymentId: 5 }],
			[9, { kind: 'cost', costId: 3 }]
		]);
		for (const odd of ['', '7', '7=private', '7=cost:0', '0=cost:3', '7=cost:3;8=cost:4', null]) {
			expect(choicesFrom([odd]).size, String(odd)).toBe(0);
		}
	});
});
