import { error } from '@sveltejs/kit';
import { readJournalSort, sortJournal } from '#lib/ledger/journal.ts';
import { getDb } from '#lib/server/db.ts';
import { readYear } from '#lib/server/year.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, url }) => {
	const { year, bookings } = readYear(getDb(), params.year) ?? error(404);
	const sort = readJournalSort(url.searchParams);
	return { year, sort, bookings: sortJournal(bookings, sort) };
};
