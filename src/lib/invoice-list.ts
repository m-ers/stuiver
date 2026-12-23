import { yearOf, type IsoDate } from './dates.ts';
import { invoiceState, type InvoiceState, type InvoiceSummary } from './invoice.ts';
import { formatMoney } from './money.ts';

/*
  The list of invoices can be narrowed down and put in another order. What was chosen is
  in the address of the page, so going back from an invoice leads to the same list.
*/

export const SHOWS = ['all', 'draft', 'open', 'paid'] as const;
export type Show = (typeof SHOWS)[number];

export const SORT_KEYS = ['number', 'client', 'date', 'due', 'amount'] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortDirection = 'asc' | 'desc';

export type ListQuery = {
	show: Show;
	/** What was typed to search for; empty for no search. */
	q: string;
	/** Only invoices dated in this year; null for all years. */
	year: number | null;
	/** The column to sort by; null for the usual order: drafts first, then the newest. */
	sort: SortKey | null;
	direction: SortDirection;
};

/** The states each tab lets through. */
const STATES: Record<Exclude<Show, 'all'>, readonly InvoiceState[]> = {
	draft: ['draft'],
	open: ['open', 'late', 'refund'],
	paid: ['paid']
};

/** The direction a column starts in: names and numbers go up, dates and amounts start at the top. */
const FIRST: Record<SortKey, SortDirection> = {
	number: 'asc',
	client: 'asc',
	date: 'desc',
	due: 'asc',
	amount: 'desc'
};

const among = <T extends string>(values: readonly T[], value: string | null): T | null =>
	values.includes(value as T) ? (value as T) : null;

/** Reads the choices from the address of the page; what cannot be read counts as not chosen. */
export function readListQuery(params: URLSearchParams): ListQuery {
	const sort = among(SORT_KEYS, params.get('sort'));
	const year = params.get('year') ?? '';
	return {
		show: among(SHOWS, params.get('show')) ?? 'all',
		q: (params.get('q') ?? '').trim().slice(0, 100),
		year: /^\d{4}$/.test(year) ? Number(year) : null,
		sort,
		direction: sort ? (among(['asc', 'desc'] as const, params.get('dir')) ?? FIRST[sort]) : 'asc'
	};
}

/** The address of the list with these choices; what is the usual is left out. */
export function listHref(query: ListQuery, change: Partial<ListQuery> = {}): string {
	const next = { ...query, ...change };
	const params = new URLSearchParams();
	if (next.show !== 'all') params.set('show', next.show);
	if (next.q !== '') params.set('q', next.q);
	if (next.year !== null) params.set('year', String(next.year));
	if (next.sort) {
		params.set('sort', next.sort);
		if (next.direction !== FIRST[next.sort]) params.set('dir', next.direction);
	}
	const text = params.toString();
	return text ? `/invoices?${text}` : '/invoices';
}

/** What a click on the head of a column leads to: sort by it, or turn the order around. */
export function sortChange(query: ListQuery, key: SortKey): Partial<ListQuery> {
	if (query.sort !== key) return { sort: key, direction: FIRST[key] };
	return { direction: query.direction === 'asc' ? 'desc' : 'asc' };
}

/** Without capitals and accents, so "cafe" finds "Café". */
const plain = (text: string) =>
	text
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase();

/** Whether every word that was typed is in the number, the client or the amount. */
function matches(invoice: InvoiceSummary, q: string, locale: string): boolean {
	const amount = (invoice.total / 100).toFixed(2);
	const text = plain(
		[
			invoice.number ?? '',
			invoice.clientName,
			// As it is shown, "€ 1.234,20", and as it is typed: "1234,20" or "1234.20".
			formatMoney(invoice.total, locale),
			amount.replace('.', ','),
			amount
		].join(' ')
	);
	return plain(q)
		.split(/\s+/)
		.every((word) => text.includes(word));
}

/** The years in which there are invoices, the latest first. */
export function yearsOf(invoices: readonly InvoiceSummary[]): number[] {
	return [...new Set(invoices.map((invoice) => yearOf(invoice.invoiceDate)))].sort((a, b) => b - a);
}

/**
 * The invoices that fit the choices, in the order that was asked for. The invoices come in
 * their usual order, which stays the order among invoices that are equal in the column.
 */
export function arrangeInvoices(
	invoices: readonly InvoiceSummary[],
	query: ListQuery,
	today: IsoDate,
	locale: string
): InvoiceSummary[] {
	const { show, q, year, sort, direction } = query;
	const kept = invoices.filter(
		(invoice) =>
			(show === 'all' || STATES[show].includes(invoiceState(invoice, today))) &&
			(year === null || yearOf(invoice.invoiceDate) === year) &&
			(q === '' || matches(invoice, q, locale))
	);
	if (!sort) return kept;

	// What an invoice is sorted by; null where the column is empty for it.
	const value = (invoice: InvoiceSummary): string | number | null => {
		switch (sort) {
			case 'number':
				return invoice.number;
			case 'client':
				return invoice.clientName;
			case 'date':
				return invoice.invoiceDate;
			case 'due':
				return invoice.number && !invoice.isCreditNote ? invoice.dueDate : null;
			case 'amount':
				return invoice.total;
		}
	};
	const names = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
	const turn = direction === 'asc' ? 1 : -1;
	return kept.toSorted((one, other) => {
		const [a, b] = [value(one), value(other)];
		// Invoices without a value in the column come last, whichever way the order goes.
		if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
		if (typeof a === 'number' && typeof b === 'number') return (a - b) * turn;
		return names.compare(String(a), String(b)) * turn;
	});
}
