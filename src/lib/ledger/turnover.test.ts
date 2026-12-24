import { describe, expect, it } from 'vitest';
import { invoiceBookings, type LedgerInvoice } from './bookings.ts';
import { accountBalances } from './balances.ts';
import { spread, turnoverOf } from './turnover.ts';
import { monthlyAmounts, yearOverview } from './year.ts';

const sum = (pieces: readonly { amount: number }[]) =>
	pieces.reduce((total, piece) => total + piece.amount, 0);

/** € 1.200,00 at 21% for the year 2027, invoiced on 1 July 2026 unless said otherwise. */
const invoice = (from: string, to: string, invoiceDate: string, base = 120_000): LedgerInvoice => ({
	id: 1,
	number: '2026-0001',
	clientName: 'Bakkerij',
	invoiceDate,
	total: base + Math.round(base * 0.21),
	vat: [{ kind: 'high', percent: 21, base, amount: Math.round(base * 0.21) }],
	periods: [{ kind: 'high', amount: base, from, to }],
	payments: []
});

/** What the year's turnover is, and whether the balance sheet of each year balances. */
function years(invoices: LedgerInvoice[], from: number, to: number) {
	const bookings = invoices.flatMap(invoiceBookings);
	return Array.from({ length: to - from + 1 }, (_, i) => {
		const overview = yearOverview(bookings, from + i);
		expect(overview.assetsTotal).toBe(overview.equityTotal + overview.liabilitiesTotal);
		return overview.revenueTotal;
	});
}

const balanceOf = (invoices: LedgerInvoice[], account: string, to: string) =>
	accountBalances(invoices.flatMap(invoiceBookings), { from: '2000-01-01', to }).find(
		(one) => one.id === account
	)!.closing;

describe('spreading an amount over a period', () => {
	it('counts by day, with a leap day, and adds up to the cent', () => {
		// 2028 has 366 days: January has 31 of them and February 29.
		const pieces = spread(36_600, { from: '2028-01-01', to: '2028-12-31' });
		expect(pieces).toHaveLength(12);
		expect(pieces.slice(0, 2)).toEqual([
			{ date: '2028-01-31', amount: 3100 },
			{ date: '2028-02-29', amount: 2900 }
		]);
		expect(sum(pieces)).toBe(36_600);
	});

	it('loses no cent when nothing divides evenly, over several years', () => {
		for (const amount of [1, 2, 100, 99_999, -99_999, -1]) {
			const pieces = spread(amount, { from: '2026-11-17', to: '2031-02-03' });
			expect(sum(pieces)).toBe(amount);
		}
		// Taking back is the exact mirror of charging.
		const period = { from: '2027-01-15', to: '2027-04-14' };
		expect(spread(-1001, period)).toEqual(
			spread(1001, period).map((piece) => ({ ...piece, amount: 0 - piece.amount }))
		);
	});

	it('takes a single day whole, and cuts a month on the given day', () => {
		expect(spread(500, { from: '2027-03-03', to: '2027-03-03' })).toEqual([
			{ date: '2027-03-03', amount: 500 }
		]);
		expect(spread(3100, { from: '2027-03-01', to: '2027-03-31' }, '2027-03-10')).toEqual([
			{ date: '2027-03-10', amount: 1000 },
			{ date: '2027-03-31', amount: 2100 }
		]);
	});

	it('leaves what has no period on the delivery date', () => {
		const mixed = {
			invoiceDate: '2027-01-01',
			deliveryDate: '2026-12-30',
			vat: [{ kind: 'high' as const, percent: 21, base: 1500 }],
			periods: [{ kind: 'high' as const, amount: 1000, from: '2027-02-01', to: '2027-02-01' }]
		};
		expect(turnoverOf(mixed)).toEqual([
			{ date: '2026-12-30', kind: 'high', amount: 500 },
			{ date: '2027-02-01', kind: 'high', amount: 1000 }
		]);
	});
});

describe('the books of an invoice with a period', () => {
	it('keeps what is invoiced before it is earned as received in advance', () => {
		const ahead = [invoice('2027-01-01', '2028-12-31', '2026-07-01', 73_100)];
		// 731 days: 2027 has 365 of them, 2028 has 366.
		expect(years(ahead, 2026, 2028)).toEqual([0, 36_500, 36_600]);
		expect(balanceOf(ahead, 'received-in-advance', '2026-12-31')).toBe(-73_100);
		expect(balanceOf(ahead, 'received-in-advance', '2027-12-31')).toBe(-36_600);
		expect(balanceOf(ahead, 'received-in-advance', '2028-12-31')).toBe(0);
	});

	it('books work done before the invoice as owed by the client from then on', () => {
		const behind = [invoice('2025-01-01', '2026-12-31', '2027-03-01', 73_000)];
		expect(years(behind, 2025, 2027)).toEqual([36_500, 36_500, 0]);
		expect(balanceOf(behind, 'receivable', '2025-12-31')).toBe(36_500);
		// The VAT comes with the last day of the work.
		expect(balanceOf(behind, 'receivable', '2026-12-31')).toBe(88_330);
		expect(balanceOf(behind, 'vat-sales-high', '2025-12-31')).toBe(0);
		expect(balanceOf(behind, 'vat-sales-high', '2026-12-31')).toBe(-15_330);
	});

	it('splits a period around the invoice date', () => {
		const around = [invoice('2026-01-01', '2027-12-31', '2026-12-31', 73_000)];
		expect(years(around, 2026, 2027)).toEqual([36_500, 36_500]);
		expect(balanceOf(around, 'receivable', '2026-12-31')).toBe(88_330);
		expect(balanceOf(around, 'received-in-advance', '2026-12-31')).toBe(-36_500);
		const months = monthlyAmounts(around.flatMap(invoiceBookings), 2027);
		expect(months.map((month) => month.revenue)).toEqual([
			3100, 2800, 3100, 3000, 3100, 3000, 3100, 3100, 3000, 3100, 3000, 3100
		]);
	});

	it('takes back with a credit note exactly what each year had', () => {
		const original = invoice('2026-05-10', '2028-03-20', '2026-05-01', 99_999);
		const credit: LedgerInvoice = {
			...original,
			id: 2,
			// Dated in the middle of the period.
			invoiceDate: '2027-06-15',
			total: -original.total,
			vat: [{ kind: 'high', percent: 21, base: -99_999, amount: -21_000 }],
			periods: [{ kind: 'high', amount: -99_999, from: '2026-05-10', to: '2028-03-20' }]
		};
		const both = [original, credit];
		expect(years(both, 2026, 2028)).toEqual([0, 0, 0]);
		expect(monthlyAmounts(both.flatMap(invoiceBookings), 2027).map((m) => m.revenue)).toEqual(
			Array(12).fill(0)
		);
		for (const account of ['receivable', 'received-in-advance', 'to-be-credited']) {
			expect(balanceOf(both, account, '2028-12-31')).toBe(0);
		}
		// At the end of 2026 the credit note was not there yet: what it takes back of that
		// year waits in between.
		const [first] = years([original], 2026, 2026);
		expect(balanceOf(both, 'to-be-credited', '2026-12-31')).toBe(-first!);
		years([credit], 2026, 2028);
	});
});
