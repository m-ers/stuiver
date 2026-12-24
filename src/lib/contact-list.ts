/*
  The list of contacts can be put in another order. What was chosen is in the address of the
  page, as on the lists of invoices and costs.
*/

export const CONTACT_SORT_KEYS = ['name', 'receive', 'pay'] as const;
export type ContactSortKey = (typeof CONTACT_SORT_KEYS)[number];

export type ContactListQuery = {
	q: string;
	/** Null for the usual order: by name. */
	sort: ContactSortKey | null;
	direction: 'asc' | 'desc';
};

/** Names start at A, amounts at the top. */
const FIRST = { name: 'asc', receive: 'desc', pay: 'desc' } as const;

export function readContactListQuery(params: URLSearchParams): ContactListQuery {
	const sort = CONTACT_SORT_KEYS.find((key) => key === params.get('sort')) ?? null;
	const asked = params.get('dir');
	return {
		q: (params.get('q') ?? '').trim().slice(0, 100),
		sort,
		direction: !sort ? 'asc' : asked === 'asc' || asked === 'desc' ? asked : FIRST[sort]
	};
}

export function contactListHref(
	query: ContactListQuery,
	change: Partial<ContactListQuery> = {}
): string {
	const next = { ...query, ...change };
	const params = new URLSearchParams();
	if (next.q !== '') params.set('q', next.q);
	if (next.sort) {
		params.set('sort', next.sort);
		if (next.direction !== FIRST[next.sort]) params.set('dir', next.direction);
	}
	const text = params.toString();
	return text ? `/contacts?${text}` : '/contacts';
}

/** What a click on the head of a column leads to: sort by it, or turn the order around. */
export function contactSortChange(
	query: ContactListQuery,
	key: ContactSortKey
): Partial<ContactListQuery> {
	if (query.sort !== key) return { sort: key, direction: FIRST[key] };
	return { direction: query.direction === 'asc' ? 'desc' : 'asc' };
}

/** The contacts, which come by name, in the order that was chosen. */
export function sortContacts<T extends { name: string; receive: number; pay: number }>(
	contacts: readonly T[],
	{ sort, direction }: ContactListQuery
): T[] {
	if (!sort) return [...contacts];
	const turn = direction === 'asc' ? 1 : -1;
	return contacts.toSorted(
		(a, b) => turn * (sort === 'name' ? a.name.localeCompare(b.name, 'nl') : a[sort] - b[sort])
	);
}
