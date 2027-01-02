import { describe, expect, it } from 'vitest';
import {
	likelyCosts,
	linesForCost,
	matchCombination,
	matchCosts,
	matchInvoices,
	mentions,
	namesAlike
} from './match.ts';

const movement = { date: '2026-04-02', amount: 12_100, name: 'Jansen BV', description: '' };
const invoice = (
	number: string,
	amount: number,
	clientName: string,
	paymentId: number | null = null,
	date = '2026-03-20'
) => ({
	invoiceId: Number(number.slice(5)),
	paymentId,
	number,
	clientName,
	amount,
	date
});
const cost = (costId: number, supplier: string, total: number, date: string, extra = {}) => ({
	costId,
	supplier,
	description: '',
	total,
	date,
	...extra
});
/** A client with a fixed amount a month, and what it pays without naming an invoice. */
const monthly = ['2026-10-01', '2026-11-01', '2026-12-01'].map((date, index) =>
	invoice(`2026-00${10 + 2 * index}`, 12_100, 'Jansen', null, date)
);

describe('matching', () => {
	it('finds an invoice number however it was typed, and no part of a longer number', () => {
		for (const text of ['factuur 2026-0001', '2026 0001', 'F20260001.']) {
			expect(mentions(text, '2026-0001'), text).toBe(true);
		}
		for (const text of ['120260001', '2026-00012', '0001']) {
			expect(mentions(text, '2026-0001'), text).toBe(false);
		}
	});

	it('compares names by the words that say something', () => {
		expect(namesAlike('BAKKERIJ JANSEN', 'Jansen B.V.')).toBe(true);
		expect(namesAlike('Van der Berg', 'Van der Linden')).toBe(false);
		for (const [a, b] of [
			['Bakkerij Smit', 'Bakkerij De Korenbloem B.V.'],
			['Stichting Mollie Payments', 'Stichting Kunst in de Wijk'],
			['Ziggo Zakelijk', 'KPN Zakelijk'],
			['Booking.com', 'bol.com']
		] as const) {
			expect(namesAlike(a, b), `${a} / ${b}`).toBe(false);
			expect(namesAlike(b, a), `${b} / ${a}`).toBe(false);
		}
		// A common word is all there is to go by when the name has no other.
		expect(namesAlike('STUDIO', 'De Studio B.V.')).toBe(true);
		expect(namesAlike('Studio Noord', 'De Studio B.V.')).toBe(false);
	});

	it('takes two letters for a name only when they are the whole name of the contact', () => {
		expect(namesAlike('NS Groep', 'NS')).toBe(true);
		expect(namesAlike('NS GROEP IZ NS REIZIGERS', 'ns')).toBe(true);
		expect(namesAlike('Kosten NS', 'KPN')).toBe(false);
		expect(namesAlike('Jo Smit', 'Jo Bakker')).toBe(false);
		// A word that only joins names is no name.
		expect(namesAlike('Jansen en Zonen', 'En')).toBe(false);
	});

	it('puts the number before the amount and the amount before the name', () => {
		const found = matchInvoices({ ...movement, description: '2026-0003' }, [
			invoice('2026-0001', 5000, 'Jansen'),
			invoice('2026-0002', 12_100, 'De Vries'),
			invoice('2026-0003', 99, 'Pietersen'),
			invoice('2026-0004', 99, 'Pietersen')
		]);
		expect(found.map((one) => one.number)).toEqual(['2026-0003', '2026-0002', '2026-0001']);
	});

	it('offers a recorded payment only with the same amount', () => {
		const found = matchInvoices(movement, [
			invoice('2026-0001', 5000, 'Jansen', 1),
			invoice('2026-0002', 12_100, 'Jansen', 2)
		]);
		expect(found.map((one) => one.paymentId)).toEqual([2]);
	});

	it('puts a payment typed for this day before an open invoice, and an old one after it', () => {
		const open = invoice('2026-0002', 12_100, 'Jansen');
		const typed = (date: string) => invoice('2026-0001', 12_100, 'Jansen', 1, date);
		const first = (date: string) => matchInvoices(movement, [open, typed(date)])[0]!.paymentId;
		expect(first('2026-04-01')).toBe(1);
		expect(first('2026-03-01')).toBeNull();
		const both = [typed('2026-03-25'), { ...typed('2026-04-03'), paymentId: 2 }];
		expect(matchInvoices(movement, both).map((one) => one.paymentId)).toEqual([2, 1]);
	});

	it('offers the oldest of equal invoices, and those from after the payment last', () => {
		const order = (date: string, description = '') =>
			matchInvoices({ ...movement, date, description }, monthly).map((one) => one.number);
		expect(order('2026-10-05')).toEqual(['2026-0010', '2026-0012', '2026-0014']);
		expect(order('2026-12-05')).toEqual(['2026-0010', '2026-0012', '2026-0014']);
		// An invoice may be dated a few days after the payment. One that is named was there.
		expect(order('2026-10-29', 'x')).toEqual(['2026-0010', '2026-0012', '2026-0014']);
		expect(order('2026-10-05', '2026-0014')[0]).toBe('2026-0014');
		// Also when the later one fits better in every other way.
		const other = invoice('2026-0009', 5000, 'Jansen', null, '2026-09-01');
		expect(
			matchInvoices({ ...movement, date: '2026-10-05' }, [monthly[1]!, other]).map(
				(one) => one.number
			)
		).toEqual(['2026-0009', '2026-0012']);
	});

	it('adds up no invoices that were not there yet, unless they are named', () => {
		const both = { ...movement, amount: 24_200, date: '2026-10-05' };
		expect(matchCombination(both, monthly)).toBeNull();
		expect(matchCombination({ ...both, date: '2026-11-05' }, monthly)).toHaveLength(2);
		const named = { ...both, description: '2026-0010 en 2026-0012' };
		expect(matchCombination(named, monthly)).toHaveLength(2);
	});

	it('finds costs of exactly this amount, the same supplier first', () => {
		const found = matchCosts({ ...movement, amount: -1250, name: 'KPN B.V.' }, [
			cost(1, 'Bruna', 1250, '2026-04-02'),
			cost(2, 'KPN', 1250, '2026-01-02'),
			cost(3, 'KPN', 1300, '2026-04-02')
		]);
		expect(found.map((one) => one.costId)).toEqual([2, 1]);
	});

	it('takes a cost of another name only when it is the only one of about this day', () => {
		const shell = { ...movement, amount: -1250, name: 'Shell Utrecht' };
		const likely = (...costs: ReturnType<typeof cost>[]) =>
			likelyCosts(matchCosts(shell, costs)).map((one) => one.costId);
		const near = cost(1, 'KPN', 1250, '2026-03-25');
		expect(likely(near, cost(2, 'KPN', 1250, '2026-02-25'))).toEqual([1]);
		expect(likely(near, cost(2, 'Bruna', 1250, '2026-04-01'))).toEqual([]);
		expect(likely(cost(2, 'KPN', 1250, '2026-02-25'))).toEqual([]);
		expect(likely(cost(2, 'KPN', 1250, '2026-04-08'))).toEqual([]);
		// The same name comes before the same day.
		expect(likely(near, cost(2, 'Shell', 1250, '2026-02-25'))).toEqual([2]);
	});

	it('knows the invoice of a supplier by its number, and until it has to be paid', () => {
		const rent = { ...movement, amount: -1250, name: 'Beheer', description: 'betreft f26 1180' };
		const bill = cost(1, 'Kantoorruimte', 1250, '2026-01-02', {
			number: 'F26-1180',
			until: '2026-02-01'
		});
		const other = cost(2, 'Beheer', 1250, '2026-04-02', { number: '12', until: '2026-05-01' });
		expect(likelyCosts(matchCosts(rent, [other, bill])).map((one) => one.costId)).toEqual([1]);
		const longer = { ...rent, description: 'F26-11801' };
		expect(likelyCosts(matchCosts(longer, [bill]))).toEqual([]);
		// Any day until it is due is the right day; a number of two signs says nothing.
		const late = { ...rent, date: '2026-04-28', description: 'pas 12' };
		expect(matchCosts(late, [other])[0]).toMatchObject({ reasons: ['name'], days: 0 });
	});

	it('finds the movements for a cost by the same rules', () => {
		const line = (name: string, date: string, description = '') => ({
			name,
			date,
			description,
			amount: -1250
		});
		const kpn = cost(1, 'KPN', 1250, '2026-04-02', { number: 'K-2026-7' });
		const found = (...lines: ReturnType<typeof line>[]) =>
			linesForCost(kpn, lines).map((one) => `${one.name} ${one.date}`);
		const named = line('Incasso', '2026-06-01', 'K-2026-7');
		expect(
			found(
				line('KPN B.V.', '2026-05-02'),
				line('KPN B.V.', '2026-04-03'),
				line('KPN B.V.', '2026-03-03'),
				named
			)
		).toEqual(['Incasso 2026-06-01', 'KPN B.V. 2026-04-03', 'KPN B.V. 2026-05-02']);
		expect(found(line('Shell', '2026-04-03'))).toEqual(['Shell 2026-04-03']);
		expect(found(line('Shell', '2026-04-03'), line('Bruna', '2026-04-04'))).toEqual([]);
		expect(linesForCost(kpn, [{ ...named, amount: 1250 }])).toEqual([]);
	});
});
