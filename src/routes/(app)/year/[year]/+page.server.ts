import { error } from '@sveltejs/kit';
import { yearOverview } from '#lib/ledger/year.ts';
import { getDb } from '#lib/server/db.ts';
import { readYear } from '#lib/server/year.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	const { year, years, over, allBookings } = readYear(getDb(), params.year) ?? error(404);
	return { year, years, over, overview: yearOverview(allBookings, year) };
};
