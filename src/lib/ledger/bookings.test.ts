import { describe, expect, it } from 'vitest';
import { vatOf, type CostCategory, type CostVat } from '../cost.ts';
import type { VatScheme } from '../company.ts';
import { nl } from '../i18n/nl.ts';
import { ACCOUNTS, accountName } from './accounts.ts';
import {
	costBookings,
	deriveBookings,
	invoiceBookings,
	type Booking,
	type LedgerCost,
	type LedgerInvoice
} from './bookings.ts';
import { accountBalances } from './balances.ts';

/** The lines of a booking as "account: amount", debit above zero. */
const linesOf = (booking: Booking) =>
	Object.fromEntries(booking.lines.map((line) => [line.account, line.amount]));

// € 1.000,00 at 21% is € 210,00 VAT; € 100,00 at 9% is € 9,00. Together € 1.319,00.
const invoice: LedgerInvoice = {
	id: 1,
	number: '2026-0001',
	clientName: 'Bakkerij Jansen',
	invoiceDate: '2026-03-30',
	total: 131_900,
	vat: [
		{ kind: 'high', percent: 21, base: 100_000, amount: 21_000 },
		{ kind: 'low', percent: 9, base: 10_000, amount: 900 }
	],
	payments: []
};

function cost(
	total: number,
	vat: CostVat,
	options: { category?: CostCategory; scheme?: VatScheme; typedVat?: number } = {}
): LedgerCost {
	const { category = 'office', scheme = 'standard', typedVat = 0 } = options;
	const date = '2026-04-02';
	return {
		id: 7,
		date,
		supplier: 'Leverancier',
		description: 'Iets',
		category,
		total,
		paidWith: 'business',
		...vatOf({ date, total, vat, typedVat, category }, scheme)
	};
}

const costLines = (one: LedgerCost) => linesOf(costBookings(one)[0]!);

describe('the bookings of an invoice', () => {
	it('books the turnover and the VAT on the invoice date', () => {
		const [sale, ...rest] = invoiceBookings(invoice);
		expect(rest).toEqual([]);
		expect(sale).toMatchObject({
			date: '2026-03-30',
			source: { type: 'invoice', id: 1 },
			reference: '2026-0001',
			party: 'Bakkerij Jansen'
		});
		expect(linesOf(sale!)).toEqual({
			receivable: 131_900,
			'revenue-high': -100_000,
			'vat-sales-high': -21_000,
			'revenue-low': -10_000,
			'vat-sales-low': -900
		});
	});

	it('books a payment on the day it was made', () => {
		const [, payment] = invoiceBookings({
			...invoice,
			payments: [{ id: 5, paidOn: '2026-04-10', amount: 131_900 }]
		});
		expect(payment).toMatchObject({ date: '2026-04-10', source: { type: 'payment', id: 5 } });
		expect(linesOf(payment!)).toEqual({ bank: 131_900, receivable: -131_900 });
	});

	it('books each payment on its own day, and money paid back the other way round', () => {
		const [, first, second, back] = invoiceBookings({
			...invoice,
			payments: [
				{ id: 1, paidOn: '2026-04-10', amount: 100_000 },
				{ id: 2, paidOn: '2026-05-02', amount: 31_900 },
				{ id: 3, paidOn: '2026-06-01', amount: -12_100 }
			]
		});
		expect([first!.date, second!.date, back!.date]).toEqual([
			'2026-04-10',
			'2026-05-02',
			'2026-06-01'
		]);
		expect(linesOf(second!)).toEqual({ bank: 31_900, receivable: -31_900 });
		expect(linesOf(back!)).toEqual({ bank: -12_100, receivable: 12_100 });
	});

	it('turns a credit note around', () => {
		const [credit] = invoiceBookings({
			...invoice,
			total: -12_100,
			vat: [{ kind: 'high', percent: 21, base: -10_000, amount: -2100 }]
		});
		expect(linesOf(credit!)).toEqual({
			receivable: -12_100,
			'revenue-high': 10_000,
			'vat-sales-high': 2100
		});
	});

	it('books reversed, zero-rated and untaxed turnover without VAT', () => {
		const [sale] = invoiceBookings({
			...invoice,
			total: 1000,
			vat: [
				{ kind: 'zero', percent: 0, base: 100, amount: 0 },
				{ kind: 'reverse-high', percent: 0, base: 200, amount: 0 },
				{ kind: 'reverse-low', percent: 0, base: 300, amount: 0 },
				{ kind: 'none', percent: 0, base: 400, amount: 0 }
			]
		});
		// The two reversed kinds share one account: 200 + 300.
		expect(sale!.lines.filter((line) => line.account === 'revenue-reversed')).toHaveLength(2);
		expect(sale!.lines.reduce((sum, line) => sum + line.amount, 0)).toBe(0);
		expect(sale!.lines.map((line) => line.account)).toEqual([
			'receivable',
			'revenue-zero',
			'revenue-reversed',
			'revenue-reversed',
			'revenue-untaxed'
		]);
	});

	it('books nothing for an invoice that comes to nothing', () => {
		expect(invoiceBookings({ ...invoice, total: 0, vat: [] })).toEqual([]);
	});

	it('refuses amounts that do not add up', () => {
		expect(() => invoiceBookings({ ...invoice, total: 131_901 })).toThrow(RangeError);
		expect(() =>
			invoiceBookings({
				...invoice,
				total: 101,
				vat: [{ kind: 'none', percent: 0, base: 100, amount: 1 }]
			})
		).toThrow(RangeError);
	});
});

describe('the booking of a cost', () => {
	it('takes the deductible VAT out of the expense', () => {
		// € 121,00 holds € 21,00 VAT.
		expect(costLines(cost(12_100, 'high'))).toEqual({
			'expense-office': 10_000,
			'vat-input': 2100,
			bank: -12_100
		});
		// € 10,90 at 9% holds € 0,90.
		expect(costLines(cost(1090, 'low'))).toEqual({
			'expense-office': 1000,
			'vat-input': 90,
			bank: -1090
		});
		expect(costLines(cost(5000, 'mixed', { typedVat: 600 }))).toEqual({
			'expense-office': 4400,
			'vat-input': 600,
			bank: -5000
		});
	});

	it('keeps VAT that cannot be deducted in the expense', () => {
		expect(costLines(cost(1090, 'low', { category: 'hospitality' }))).toEqual({
			'expense-hospitality': 1090,
			bank: -1090
		});
	});

	it.each(['reverse', 'eu', 'outside-eu'] as const)('owes and deducts the VAT: %s', (kind) => {
		// 21% of € 50,00 is € 10,50, on top of what the supplier was paid.
		expect(costLines(cost(5000, kind))).toEqual({
			'expense-office': 5000,
			'vat-input': 1050,
			'vat-reverse-charge': -1050,
			bank: -5000
		});
	});

	it('owes reversed VAT that cannot be deducted, as an expense', () => {
		const one = { ...cost(5000, 'eu'), deductibleVat: 0 };
		expect(costLines(one)).toEqual({
			'expense-office': 6050,
			'vat-reverse-charge': -1050,
			bank: -5000
		});
	});

	it.each(['kor', 'exempt'] as const)('books the whole amount as expense: %s', (scheme) => {
		expect(costLines(cost(12_100, 'high', { scheme }))).toEqual({
			'expense-office': 12_100,
			bank: -12_100
		});
	});

	it('turns a refund around', () => {
		expect(costLines(cost(-12_100, 'high'))).toEqual({
			'expense-office': -10_000,
			'vat-input': -2100,
			bank: 12_100
		});
		expect(costLines(cost(-5000, 'outside-eu'))).toEqual({
			'expense-office': -5000,
			'vat-input': -1050,
			'vat-reverse-charge': 1050,
			bank: 5000
		});
	});

	it('is dated and paid from the business account on the date of the cost', () => {
		expect(costBookings(cost(100, 'none'))[0]).toMatchObject({
			date: '2026-04-02',
			source: { type: 'cost', id: 7 },
			reference: 'Iets',
			party: 'Leverancier'
		});
	});
});

describe('a purchase that is depreciated', () => {
	// € 1.815,00 holds € 315,00 VAT: € 1.500,00 goes to the assets.
	const laptop: LedgerCost = {
		...cost(181_500, 'high', { category: 'equipment' }),
		depreciation: { years: 5, residualValue: 0 }
	};

	/** What was depreciated in the bookings dated from the one day up to the other. */
	const depreciated = (bookings: Booking[], from: string, to: string) =>
		accountBalances(bookings, { from, to }).find((one) => one.id === 'depreciation')!.debit;

	it('goes to the assets and from there to the expenses, month by month', () => {
		const [purchase, ...months] = costBookings(laptop, '2027-02-15');
		expect(linesOf(purchase!)).toEqual({
			'fixed-assets': 150_000,
			'vat-input': 31_500,
			bank: -181_500
		});
		// April 2026 to February 2027, € 25,00 each.
		expect(months).toHaveLength(11);
		expect(months[0]).toMatchObject({
			date: '2026-04-30',
			source: { type: 'depreciation', id: 7 },
			party: 'Leverancier'
		});
		expect(linesOf(months[0]!)).toEqual({ depreciation: 2_500, 'fixed-assets': -2_500 });
		expect(months.at(-1)).toMatchObject({ date: '2027-02-15' });
	});

	it('depreciates VAT that cannot be deducted with the rest', () => {
		const one: LedgerCost = {
			...cost(181_500, 'high', { category: 'equipment', scheme: 'kor' }),
			depreciation: { years: 5, residualValue: 0 }
		};
		const bookings = costBookings(one, '2027-01-01');
		expect(linesOf(bookings[0]!)).toEqual({ 'fixed-assets': 181_500, bank: -181_500 });
		// A fifth of € 1.815,00 is € 363,00; 9 months of it € 272,25.
		expect(depreciated(bookings, '2026-01-01', '2026-12-31')).toBe(27_225);
	});

	it('gives the right balances for any period', () => {
		const bookings = deriveBookings([], [laptop], '2027-02-15');
		const of = (from: string, to: string, id: string) =>
			accountBalances(bookings, { from, to }).find((one) => one.id === id);
		// The second quarter of 2026 is April, May and June; the third is as much.
		expect(depreciated(bookings, '2026-04-01', '2026-06-30')).toBe(7_500);
		expect(depreciated(bookings, '2026-07-01', '2026-09-30')).toBe(7_500);
		expect(of('2026-01-01', '2026-06-30', 'fixed-assets')!.closing).toBe(142_500);
		expect(depreciated(bookings, '2026-01-01', '2026-12-31')).toBe(22_500);
		expect(of('2027-01-01', '2027-12-31', 'fixed-assets')).toMatchObject({
			opening: 127_500,
			closing: 122_500
		});
		expect(of('2027-01-01', '2027-12-31', 'expense-equipment')!.closing).toBe(0);
	});
});

describe('the date of a sale', () => {
	const dateOf = (changes: Partial<LedgerInvoice>) =>
		invoiceBookings({ ...invoice, ...changes })[0]!.date;

	it('is the delivery date, and without one the invoice date', () => {
		expect(dateOf({ deliveryDate: '2026-02-28' })).toBe('2026-02-28');
		expect(dateOf({ deliveryDate: '' })).toBe('2026-03-30');
		expect(dateOf({})).toBe('2026-03-30');
	});

	it('keeps work invoiced in advance out of the turnover until it is done', () => {
		const made = invoiceBookings({ ...invoice, deliveryDate: '2027-01-10', payments: [] });
		expect(made.map((one) => one.date)).toEqual(['2026-03-30', '2027-01-10']);
		const sum = (upTo: string, account: string) =>
			made
				.filter((one) => one.date <= upTo)
				.flatMap((one) => one.lines)
				.filter((line) => line.account.startsWith(account))
				.reduce((total, line) => total + line.amount, 0);
		expect(sum('2026-12-31', 'receivable')).toBe(invoice.total);
		expect(sum('2026-12-31', 'revenue')).toBe(0);
		expect(sum('2026-12-31', 'received-in-advance')).toBeLessThan(0);
		expect(sum('2027-12-31', 'received-in-advance')).toBe(0);
		expect(sum('2027-12-31', 'revenue')).toBeLessThan(0);
	});
});

describe('all bookings', () => {
	it('come out oldest first', () => {
		const made = deriveBookings(
			[{ ...invoice, payments: [{ id: 1, paidOn: '2026-04-02', amount: 131_900 }] }],
			[cost(100, 'none')]
		);
		expect(made.map((one) => [one.date, one.source.type])).toEqual([
			['2026-03-30', 'invoice'],
			['2026-04-02', 'cost'],
			['2026-04-02', 'payment']
		]);
	});
});

describe('the chart of accounts', () => {
	it('has a name for every account', () => {
		for (const account of ACCOUNTS) expect(accountName(account.id, nl)).toBeTruthy();
		expect(accountName('expense-travel', nl)).toBe(nl.costs.categories.travel);
		expect(accountName('bank', nl)).toBe('Zakelijke rekening');
	});
});
