import { costState, isOwed, type Cost, type CostCategory } from './cost.ts';
import { todayInTheNetherlands, type IsoDate } from './dates.ts';
import { inPeriod, readPeriod, type ListPeriod } from './list-period.ts';
import { formatMoney } from './money.ts';
import { periodKey } from './vat-period.ts';

/*
  The list of costs can be searched and put in another order, like the list of invoices.
  What was chosen is in the address of the page, so going back leads to the same list.
*/

export const COST_SORT_KEYS = ['date', 'supplier', 'category', 'amount'] as const;
export type CostSortKey = (typeof COST_SORT_KEYS)[number];
export type SortDirection = 'asc' | 'desc';

export type CostListQuery = {
	/** What was typed to search for; empty for no search. */
	q: string;
	/** Only costs dated in this period; null for all periods. */
	period: ListPeriod;
	/** The column to sort by; null for the usual order: the newest first. */
	sort: CostSortKey | null;
	direction: SortDirection;
	/** Only drafts, costs to pay, late or paid ones; null for all. */
	show: CostShow | null;
};

export const COST_SHOWS = ['draft', 'open', 'late', 'paid'] as const;
export type CostShow = (typeof COST_SHOWS)[number];

/** The direction a column starts in: names go up, dates and amounts start at the top. */
const FIRST: Record<CostSortKey, SortDirection> = {
	date: 'desc',
	supplier: 'asc',
	category: 'asc',
	amount: 'desc'
};

const among = <T extends string>(values: readonly T[], value: string | null): T | null =>
	values.includes(value as T) ? (value as T) : null;

/** Reads the choices from the address of the page; what cannot be read counts as not chosen. */
export function readCostListQuery(params: URLSearchParams): CostListQuery {
	const sort = among(COST_SORT_KEYS, params.get('sort'));
	return {
		q: (params.get('q') ?? '').trim().slice(0, 100),
		period: readPeriod(params),
		sort,
		direction: sort ? (among(['asc', 'desc'] as const, params.get('dir')) ?? FIRST[sort]) : 'desc',
		show: among(COST_SHOWS, params.get('show'))
	};
}

/** The address of the list with these choices; what is the usual is left out. */
export function costListHref(query: CostListQuery, change: Partial<CostListQuery> = {}): string {
	const next = { ...query, ...change };
	const params = new URLSearchParams();
	if (next.q !== '') params.set('q', next.q);
	if (next.period) params.set('period', periodKey(next.period));
	if (next.sort) {
		params.set('sort', next.sort);
		if (next.direction !== FIRST[next.sort]) params.set('dir', next.direction);
	}
	if (next.show) params.set('show', next.show);
	const text = params.toString();
	return text ? `/costs?${text}` : '/costs';
}

/** What a click on the head of a column leads to: sort by it, or turn the order around. */
export function costSortChange(query: CostListQuery, key: CostSortKey): Partial<CostListQuery> {
	if (query.sort !== key) return { sort: key, direction: FIRST[key] };
	return { direction: query.direction === 'asc' ? 'desc' : 'asc' };
}

/** Without capitals and accents, so "cafe" finds "Café". */
const plain = (text: string) =>
	text
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase();

/**
 * The costs that fit the choices, in the order that was asked for. The costs come in their
 * usual order, which stays the order among costs that are equal in the column.
 * `categoryNames` are the names as the screen shows them: they are searched and sorted by.
 */
export function arrangeCosts(
	costs: readonly Cost[],
	query: CostListQuery,
	categoryNames: Record<CostCategory, string>,
	locale: string,
	today: IsoDate = todayInTheNetherlands()
): Cost[] {
	const { q, period, sort, direction, show } = query;
	const words = plain(q).split(/\s+/);
	const matches = (cost: Cost) => {
		const amount = (cost.total / 100).toFixed(2);
		const text = plain(
			[
				cost.supplier,
				cost.description,
				categoryNames[cost.category],
				cost.invoice?.number ?? '',
				// As it is shown, "€ 1.234,20", and as it is typed: "1234,20" or "1234.20".
				formatMoney(cost.total, locale),
				amount.replace('.', ','),
				amount
			].join(' ')
		);
		return words.every((word) => text.includes(word));
	};
	// What is late is still to be paid as well.
	const shown = (cost: Cost) =>
		show === null || (show === 'open' ? isOwed(cost) : show === costState(cost, today));
	const kept = costs.filter(
		(cost) => shown(cost) && inPeriod(cost.date, period) && (q === '' || matches(cost))
	);
	if (!sort) return kept;

	const names = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
	const turn = direction === 'asc' ? 1 : -1;
	return kept.toSorted((one, other) => {
		switch (sort) {
			case 'date':
				return one.date.localeCompare(other.date) * turn;
			case 'supplier':
				return names.compare(one.supplier, other.supplier) * turn;
			case 'category':
				return names.compare(categoryNames[one.category], categoryNames[other.category]) * turn;
			case 'amount':
				return (one.total - other.total) * turn;
		}
	});
}
