import { describe, expect, it } from 'vitest';
import { propose } from './propose.ts';

const line = (id: number, date: string, amount: number, name: string, description = '') => ({
	id,
	date,
	amount,
	name,
	description
});
const invoice = (number: string, amount: number, clientName: string, date: string, extra = {}) => ({
	invoiceId: Number(number.slice(5)),
	paymentId: null,
	number,
	clientName,
	amount,
	date,
	...extra
});
const cost = (costId: number, supplier: string, total: number, date: string, extra = {}) => ({
	costId,
	supplier,
	description: '',
	total,
	date,
	...extra
});

/** What is proposed per line, as "2026-0001!" for a certain one. */
function said(
	lines: ReturnType<typeof line>[],
	invoices: ReturnType<typeof invoice>[],
	costs: ReturnType<typeof cost>[] = [],
	numbers = invoices.map((one) => one.number)
) {
	const found = propose(lines, { invoices, costs, numbers });
	return lines.map(({ id }) => {
		const one = found.get(id);
		if (!one) return '';
		const what =
			one.kind === 'invoices'
				? one.invoices.map(({ number }) => number).join('+')
				: one.kind === 'invoice'
					? one.invoice.number
					: `cost ${one.cost.costId}`;
		return one.certain ? `${what}!` : what;
	});
}

const monthly = [
	invoice('2026-0010', 12_100, 'Jansen', '2026-10-01'),
	invoice('2026-0012', 12_100, 'Jansen', '2026-11-01'),
	invoice('2026-0014', 12_100, 'Jansen', '2026-12-01')
];
const paid = [
	line(1, '2026-10-05', 12_100, 'Jansen BV'),
	line(2, '2026-11-05', 12_100, 'Jansen BV'),
	line(3, '2026-12-05', 12_100, 'Jansen BV')
];

describe('proposals for a whole file', () => {
	it('gives each of three equal payments the invoice of its own month', () => {
		const own = ['2026-0010!', '2026-0012!', '2026-0014!'];
		expect(said(paid, monthly)).toEqual(own);
		// Also in the order of the screen, the newest first.
		expect(said([...paid].reverse(), monthly)).toEqual([...own].reverse());
	});

	it('is not certain while two invoices fit, and then starts with the oldest', () => {
		expect(said(paid.slice(1), monthly)).toEqual(['2026-0010', '2026-0012']);
		// What one payment names is no choice for the other any more.
		const named = { ...paid[2]!, description: 'factuur 2026-0012' };
		expect(said([paid[1]!, named], monthly)).toEqual(['2026-0010!', '2026-0012!']);
	});

	it('is certain of a number only with exactly the amount', () => {
		const number = (amount: number, text = '2026-0010') =>
			said([line(1, '2026-10-05', amount, 'P. Jansen', text)], monthly)[0];
		expect(number(12_100)).toBe('2026-0010!');
		expect(number(6000)).toBe('2026-0010');
		expect(number(12_100, '2026-0010 of 2026-0012')).toBe('2026-0010');
	});

	it('offers an invoice to the second part payment too, but not to a second full one', () => {
		const half = (id: number) => line(id, '2026-10-05', 6050, 'Jansen', '2026-0010');
		expect(said([half(1), half(2)], monthly)).toEqual(['2026-0010', '2026-0010']);
		const full = (id: number) => line(id, '2026-10-05', 12_100, 'Jansen', '2026-0010');
		expect(said([full(1), full(2)], monthly)).toEqual(['2026-0010!', '']);
	});

	it('proposes no other invoice when the description names one that is paid', () => {
		const again = line(1, '2026-12-05', 12_100, 'Jansen', 'Factuur 2026-0010');
		const numbers = monthly.map((one) => one.number);
		expect(said([again], [monthly[1]!], [], numbers)).toEqual(['']);
		// A number that is not known here, such as one of the bookkeeping before this one.
		for (const text of ['2026-0010', 'Factuurnr. 188', 'factuur F-188', 'inv 20250031']) {
			const old = { ...again, description: text };
			expect(said([old], [monthly[1]!]), text).toEqual(['2026-0012']);
		}
		const month = { ...again, description: 'Factuur van december' };
		expect(said([month], [monthly[1]!])).toEqual(['2026-0012!']);
	});

	it('is not certain of a name that shares one word, such as the town', () => {
		const shell = line(1, '2026-12-10', -3500, 'Shell Utrecht');
		const near = (supplier: string) => said([shell], [], [cost(1, supplier, 3500, '2026-12-08')]);
		expect(near('Gemeente Utrecht')).toEqual(['cost 1']);
		expect(near('Shell')).toEqual(['cost 1!']);
		expect(near('Shell Tankstation Utrecht B.V.')).toEqual(['cost 1!']);
		const client = [invoice('2026-0010', 12_100, 'Jansen Utrecht', '2026-10-01')];
		expect(said([line(1, '2026-10-05', 12_100, 'De Vries Utrecht')], client)).toEqual([
			'2026-0010'
		]);
		const train = [cost(1, 'NS', 3500, '2026-12-08')];
		expect(said([line(1, '2026-12-08', -3500, 'NS Groep')], [], train)).toEqual(['cost 1!']);
	});

	it('gives a receipt to the movement of its own day, not to one of the day before', () => {
		const park = (id: number, date: string) => line(id, date, -500, 'Q-Park');
		const receipt = [cost(1, 'Q-Park', 500, '2026-12-05')];
		expect(said([park(1, '2026-12-04'), park(2, '2026-12-05')], [], receipt)).toEqual([
			'',
			'cost 1!'
		]);
		expect(said([park(1, '2026-12-05'), park(2, '2026-12-12')], [], receipt)).toEqual([
			'cost 1!',
			''
		]);
		// As near to one as to the other: somebody has to look.
		expect(said([park(1, '2026-12-04'), park(2, '2026-12-06')], [], receipt)).toEqual([
			'cost 1',
			''
		]);
		const typed = [invoice('2026-0010', 12_100, 'Jansen', '2026-10-05', { paymentId: 7 })];
		const before = line(9, '2026-10-02', 12_100, 'Jansen BV');
		expect(said([before, paid[0]!], typed)).toEqual(['', '2026-0010!']);
	});

	it('is not certain when one payment came just before the invoice and another after it', () => {
		const before = line(9, '2026-11-29', 12_100, 'Jansen BV');
		expect(said([before, paid[2]!], [monthly[2]!])).toEqual(['2026-0014', '']);
		expect(said([before], [monthly[2]!])).toEqual(['2026-0014!']);
		// After the day of the invoice the first payment is the one.
		expect(said(paid.slice(0, 2), [monthly[0]!])).toEqual(['2026-0010!', '']);
	});

	it('proposes nothing for the amount or the name alone', () => {
		const open = [invoice('2026-0018', 81_675, 'Bakkerij De Korenbloem', '2026-12-22')];
		const lines = [
			line(1, '2026-12-28', 2500, 'Bakkerij Smit', 'terugbetaling taart'),
			line(2, '2026-12-28', 2500, 'De Korenbloem'),
			line(3, '2026-12-28', 81_675, 'Pietersen')
		];
		expect(said(lines, open)).toEqual(['', '', '']);
	});

	it('ties a payment typed by hand, but is certain of it only for about that day', () => {
		const typed = [invoice('2026-0010', 12_100, 'Jansen', '2026-10-04', { paymentId: 7 })];
		expect(said([paid[0]!], typed)).toEqual(['2026-0010!']);
		expect(said([paid[1]!], typed)).toEqual(['2026-0010']);
	});

	it('proposes money back only for what is owed', () => {
		const owed = [invoice('2026-0010', -5000, 'Jansen', '2026-10-01')];
		expect(said([line(1, '2026-10-05', -5000, 'Jansen')], owed)).toEqual(['2026-0010!']);
		expect(said([line(1, '2026-10-05', 5000, 'Jansen')], owed)).toEqual(['']);
	});

	it('gives two transfers for several invoices each their own', () => {
		const four = [1, 2, 3, 4].map((n) =>
			invoice(`2026-000${n}`, 12_100, 'Jansen', `2026-09-0${n}`)
		);
		const both = [line(1, '2026-10-05', 24_200, 'Jansen'), line(2, '2026-10-06', 24_200, 'Jansen')];
		expect(said(both, four)).toEqual(['2026-0001+2026-0002', '2026-0003+2026-0004']);
	});

	it('gives each month its own cost, and a stranger none of them', () => {
		const kpn = [10, 11, 12].map((month) => cost(month, 'KPN Zakelijk', 3500, `2026-${month}-15`));
		const lines = [
			line(1, '2026-10-15', -3500, 'KPN B.V.'),
			line(2, '2026-11-16', -3500, 'KPN B.V.'),
			line(3, '2026-12-15', -3500, 'KPN B.V.'),
			line(4, '2026-12-16', -3500, 'Shell Utrecht')
		];
		expect(said(lines, [], kpn)).toEqual(['cost 10!', 'cost 11!', 'cost 12!', '']);
		// The only cost of about that day is worth a look, and no more than that.
		expect(said([lines[3]!], [], kpn)).toEqual(['cost 12']);
		// Of two that fit as well neither is certain.
		const twice = [cost(1, 'KPN', 3500, '2026-12-14'), cost(2, 'KPN', 3500, '2026-12-16')];
		expect(said([lines[2]!], [], twice)).toEqual(['cost 1']);
		// A cost of another month is not certain either.
		expect(said([lines[2]!], [], [kpn[0]!])).toEqual(['cost 10']);
	});

	it('is certain of a supplier by the number of its invoice, also long after it was due', () => {
		const rent = (open: boolean) => [
			cost(1, 'Kantoorruimte', 42_350, '2026-11-01', {
				number: 'F26-1180',
				until: '2026-12-01',
				open
			}),
			cost(2, 'Kantoorruimte', 42_350, '2026-12-15', { number: 'F26-1201', until: '2027-01-14' })
		];
		const pays = (text: string, open = true) =>
			said([line(1, '2026-12-29', -42_350, 'Kantoorruimte', text)], [], rent(open));
		expect(pays('F26-1180')).toEqual(['cost 1!']);
		// Without it the older one may be meant as well, until that is paid.
		expect(pays('')).toEqual(['cost 2']);
		expect(pays('', false)).toEqual(['cost 2!']);
	});
});
