import { describe, expect, it } from 'vitest';
import {
	arrangeInvoices,
	listHref,
	readListQuery,
	sortChange,
	yearsOf,
	type ListQuery
} from './invoice-list.ts';
import type { InvoiceSummary } from './invoice.ts';

const today = '2026-12-23';

const invoice = (id: number, fields: Partial<InvoiceSummary>): InvoiceSummary => ({
	id,
	status: 'issued',
	number: `2026-${String(id).padStart(4, '0')}`,
	clientId: 1,
	clientName: 'Bakkerij De Korenbloem B.V.',
	invoiceDate: '2026-06-01',
	dueDate: '2026-06-15',
	total: 10000,
	paidOn: null,
	paidAmount: 0,
	isCreditNote: false,
	creditedTotal: 0,
	...fields
});

// In the usual order: the draft first, then the newest invoice first.
const draft = invoice(9, { status: 'draft', number: null, clientName: 'Café Zon', total: 5000 });
const open = invoice(3, { invoiceDate: '2026-12-20', dueDate: '2027-01-03', total: 123420 });
const late = invoice(2, { clientName: 'Atelier Çelik', total: 46283 });
const paid = invoice(1, {
	invoiceDate: '2025-03-01',
	dueDate: '2025-03-15',
	number: '2025-0001',
	paidOn: '2025-03-10',
	paidAmount: 30855,
	total: 30855
});
const all = [draft, open, late, paid];

const query = (text = '') => readListQuery(new URLSearchParams(text));
const ids = (list: InvoiceSummary[]) => list.map(({ id }) => id);
const arrange = (text: string) => ids(arrangeInvoices(all, query(text), today, 'nl-NL'));

describe('readListQuery', () => {
	it('starts with everything in the usual order', () => {
		expect(query()).toEqual({ show: 'all', q: '', year: null, sort: null, direction: 'asc' });
	});

	it('reads what was chosen', () => {
		expect(query('show=open&q=+koren+&year=2026&sort=amount&dir=asc')).toEqual({
			show: 'open',
			q: 'koren',
			year: 2026,
			sort: 'amount',
			direction: 'asc'
		});
	});

	it('takes what it cannot read for not chosen', () => {
		expect(query('show=late&year=26&sort=colour&dir=up')).toEqual(query());
	});

	it('starts dates and amounts at the top, names and numbers at the bottom', () => {
		expect(query('sort=date').direction).toBe('desc');
		expect(query('sort=amount').direction).toBe('desc');
		expect(query('sort=client').direction).toBe('asc');
		expect(query('sort=number').direction).toBe('asc');
	});
});

describe('listHref', () => {
	it('leaves out what is the usual', () => {
		expect(listHref(query())).toBe('/invoices');
		expect(listHref(query('sort=date&dir=desc'))).toBe('/invoices?sort=date');
	});

	it('keeps the other choices when one changes', () => {
		const href = listHref(query('show=open&q=koren&year=2026'), { show: 'paid' });
		expect(href).toBe('/invoices?show=paid&q=koren&year=2026');
	});

	it('reads back what it wrote', () => {
		const chosen: ListQuery = {
			show: 'draft',
			q: 'café zon',
			year: 2025,
			sort: 'client',
			direction: 'desc'
		};
		expect(readListQuery(new URL(listHref(chosen), 'http://x').searchParams)).toEqual(chosen);
	});
});

describe('sortChange', () => {
	it('sorts by a column, and turns the order around on the second click', () => {
		const first = { ...query(), ...sortChange(query(), 'amount') };
		expect(first).toMatchObject({ sort: 'amount', direction: 'desc' });
		expect(sortChange(first, 'amount')).toEqual({ direction: 'asc' });
		expect(sortChange(first, 'client')).toEqual({ sort: 'client', direction: 'asc' });
	});
});

describe('arrangeInvoices', () => {
	it('keeps the usual order when nothing is chosen', () => {
		expect(arrange('')).toEqual([9, 3, 2, 1]);
	});

	it('narrows down by tab and by year', () => {
		expect(arrange('show=draft')).toEqual([9]);
		expect(arrange('show=open')).toEqual([3, 2]);
		expect(arrange('show=paid')).toEqual([1]);
		expect(arrange('year=2025')).toEqual([1]);
		expect(arrange('year=2026&show=paid')).toEqual([]);
	});

	it('finds by number, by client and by amount', () => {
		expect(arrange('q=2025-0001')).toEqual([1]);
		expect(arrange('q=korenbloem')).toEqual([3, 1]);
		// Without capitals and accents.
		expect(arrange('q=cafe')).toEqual([9]);
		expect(arrange('q=celik')).toEqual([2]);
		// As it is shown and as it is typed.
		expect(arrange('q=462,83')).toEqual([2]);
		expect(arrange('q=1.234,20')).toEqual([3]);
		expect(arrange('q=1234')).toEqual([3]);
		// Every word has to fit.
		expect(arrange('q=korenbloem+2025')).toEqual([1]);
		expect(arrange('q=korenbloem+zon')).toEqual([]);
	});

	it('sorts by each column, both ways', () => {
		expect(arrange('sort=amount')).toEqual([3, 2, 1, 9]);
		expect(arrange('sort=amount&dir=asc')).toEqual([9, 1, 2, 3]);
		expect(arrange('sort=date&dir=asc')).toEqual([1, 9, 2, 3]);
		expect(arrange('sort=client')).toEqual([2, 3, 1, 9]);
		expect(arrange('sort=client&dir=desc')).toEqual([9, 3, 1, 2]);
	});

	it('puts invoices without a number or a due date last, whichever way', () => {
		expect(arrange('sort=number')).toEqual([1, 2, 3, 9]);
		expect(arrange('sort=number&dir=desc')).toEqual([3, 2, 1, 9]);
		expect(arrange('sort=due')).toEqual([1, 2, 3, 9]);
		expect(arrange('sort=due&dir=desc')).toEqual([3, 2, 1, 9]);
	});
});

describe('yearsOf', () => {
	it('gives the years with invoices, the latest first', () => {
		expect(yearsOf(all)).toEqual([2026, 2025]);
		expect(yearsOf([])).toEqual([]);
	});
});
