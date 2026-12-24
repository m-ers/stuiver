import { describe, expect, it } from 'vitest';
import {
	arrangeCosts,
	costListHref,
	costSortChange,
	readCostListQuery,
	type CostListQuery
} from './cost-list.ts';
import type { Cost } from './cost.ts';
import { nl } from './i18n/nl.ts';

const cost = (id: number, fields: Partial<Cost>): Cost => ({
	id,
	date: '2026-06-01',
	supplier: 'Bruna',
	description: '',
	category: 'office',
	total: 1210,
	vat: 'high',
	vatAmount: 210,
	deductibleVat: 210,
	paidWith: 'business',
	receipt: null,
	...fields
});

// In their usual order: the newest first.
const costs = [
	cost(4, { date: '2026-11-03', supplier: 'Café De Zwaan', category: 'hospitality', total: 5450 }),
	cost(3, {
		date: '2026-09-14',
		supplier: 'TransIP',
		description: 'Hosting',
		category: 'software',
		total: 12342
	}),
	cost(2, { date: '2026-06-01', supplier: 'bruna', description: 'Printpapier' }),
	cost(1, { date: '2025-12-30', supplier: 'NS', category: 'travel', total: 2680 })
];

const usual: CostListQuery = { q: '', period: null, sort: null, direction: 'desc', show: null };
const ids = (query: Partial<CostListQuery>) =>
	arrangeCosts(costs, { ...usual, ...query }, nl.costs.categories, 'nl-NL').map((one) => one.id);

describe('the choices in the address of the list of costs', () => {
	const read = (address: string) => readCostListQuery(new URLSearchParams(address));

	it('are the usual ones when nothing is chosen', () => {
		expect(read('')).toEqual(usual);
	});

	it('are read, and what cannot be read counts as not chosen', () => {
		expect(read('q=+bruna+&period=2026-m3&sort=supplier')).toEqual({
			q: 'bruna',
			period: { year: 2026, unit: 'month', n: 3 },
			sort: 'supplier',
			direction: 'asc',
			show: null
		});
		expect(read('period=26&sort=colour&dir=asc')).toEqual(usual);
		expect(read('sort=amount').direction).toBe('desc');
		expect(read('sort=amount&dir=asc').direction).toBe('asc');
		expect(read('show=late').show).toBe('late');
		expect(costListHref(usual, { show: 'open' })).toBe('/costs?show=open');
	});

	it('are written back without what is the usual', () => {
		expect(costListHref(usual)).toBe('/costs');
		expect(costListHref(usual, { q: 'ns', period: { year: 2025, unit: 'year', n: 1 } })).toBe(
			'/costs?q=ns&period=2025-y'
		);
		expect(costListHref(usual, { sort: 'date', direction: 'desc' })).toBe('/costs?sort=date');
		expect(costListHref(usual, { sort: 'date', direction: 'asc' })).toBe(
			'/costs?sort=date&dir=asc'
		);
	});

	it('turn the order around on a second click on the same head', () => {
		expect(costSortChange(usual, 'amount')).toEqual({ sort: 'amount', direction: 'desc' });
		expect(costSortChange({ ...usual, sort: 'amount' }, 'amount')).toEqual({ direction: 'asc' });
	});
});

describe('the list of costs', () => {
	it('keeps its usual order when nothing is chosen', () => {
		expect(ids({})).toEqual([4, 3, 2, 1]);
	});

	it('is searched by supplier, description, category and amount', () => {
		expect(ids({ q: 'cafe' })).toEqual([4]);
		expect(ids({ q: 'printpapier' })).toEqual([2]);
		expect(ids({ q: 'reiskosten' })).toEqual([1]);
		expect(ids({ q: '123,42' })).toEqual([3]);
		expect(ids({ q: 'bruna hosting' })).toEqual([]);
	});

	it('is narrowed down to a period', () => {
		expect(ids({ period: { year: 2025, unit: 'year', n: 1 } })).toEqual([1]);
	});

	it('is sorted by a column, either way', () => {
		expect(ids({ sort: 'date', direction: 'asc' })).toEqual([1, 2, 3, 4]);
		expect(ids({ sort: 'supplier', direction: 'asc' })).toEqual([2, 4, 1, 3]);
		expect(ids({ sort: 'amount', direction: 'desc' })).toEqual([3, 4, 1, 2]);
		// By the name on the screen: Eten en drinken, Kantoorartikelen, Reiskosten, Software.
		expect(ids({ sort: 'category', direction: 'asc' })).toEqual([4, 2, 1, 3]);
	});
});
