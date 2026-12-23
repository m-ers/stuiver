import { error } from '@sveltejs/kit';
import { texts } from '#lib/i18n/index.ts';
import { journalCsv } from '#lib/ledger/journal.ts';
import { getDb } from '#lib/server/db.ts';
import { readYear } from '#lib/server/year.ts';
import type { RequestHandler } from './$types';

/** The journal of a year as a file, the oldest booking first. */
export const GET: RequestHandler = ({ params, locals }) => {
	const { year, bookings } = readYear(getDb(), params.year) ?? error(404);
	const t = texts(locals.language);
	return new Response(journalCsv(bookings, t), {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="${t.journal.fileName(year)}"`
		}
	});
};
