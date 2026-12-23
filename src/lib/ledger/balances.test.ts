import { describe, expect, it } from 'vitest';
import { accountBalances } from './balances.ts';
import type { Booking } from './bookings.ts';

const sale = (date: string, amount: number): Booking => ({
	date,
	source: { type: 'invoice', id: 1 },
	reference: '',
	party: '',
	lines: [
		{ account: 'receivable', amount },
		{ account: 'revenue-untaxed', amount: -amount }
	]
});

const bookings = [
	sale('2025-12-31', 1000),
	sale('2026-01-01', 200),
	sale('2026-03-31', -50),
	sale('2026-04-01', 9999)
];

describe('account balances', () => {
	const balances = accountBalances(bookings, { from: '2026-01-01', to: '2026-03-31' });
	const of = (id: string) => balances.find((balance) => balance.id === id);

	it('splits what came before from what was booked in the period', () => {
		// Opening 1000; in the period +200 and -50; the booking of April is left out.
		expect(of('receivable')).toEqual({
			id: 'receivable',
			kind: 'asset',
			opening: 1000,
			debit: 200,
			credit: 50,
			closing: 1150
		});
		expect(of('revenue-untaxed')).toMatchObject({
			opening: -1000,
			debit: 50,
			credit: 200,
			closing: -1150
		});
	});

	it('lists every account, also the unused ones, and balances', () => {
		expect(of('bank')).toMatchObject({ opening: 0, debit: 0, credit: 0, closing: 0 });
		expect(balances.reduce((sum, balance) => sum + balance.closing, 0)).toBe(0);
	});

	it('refuses what is not a period', () => {
		expect(() => accountBalances([], { from: '2026-02-01', to: '2026-01-01' })).toThrow(RangeError);
		expect(() => accountBalances([], { from: '2026-02-30', to: '2026-03-01' })).toThrow(RangeError);
	});
});
