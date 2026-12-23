import { describe, expect, it } from 'vitest';
import { matchCosts, matchInvoices, mentions, namesAlike } from './match.ts';

const movement = { date: '2026-04-02', amount: 12_100, name: 'Jansen BV', description: '' };
const invoice = (
	number: string,
	amount: number,
	clientName: string,
	paymentId: number | null = null
) => ({
	invoiceId: Number(number.slice(5)),
	paymentId,
	number,
	clientName,
	amount,
	date: '2026-03-20'
});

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

	it('finds costs of exactly this amount, the same supplier first', () => {
		const cost = (costId: number, supplier: string, total: number, date: string) => ({
			costId,
			supplier,
			description: '',
			total,
			date
		});
		const found = matchCosts({ ...movement, amount: -1250, name: 'KPN B.V.' }, [
			cost(1, 'Bruna', 1250, '2026-04-02'),
			cost(2, 'KPN', 1250, '2026-01-02'),
			cost(3, 'KPN', 1300, '2026-04-02')
		]);
		expect(found.map((one) => one.costId)).toEqual([2, 1]);
	});
});
