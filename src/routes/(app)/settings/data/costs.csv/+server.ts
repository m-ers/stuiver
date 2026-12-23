import { texts } from '#lib/i18n/index.ts';
import { getDb } from '#lib/server/db.ts';
import { askedYear, download } from '#lib/server/download.ts';
import { costsCsv } from '#lib/server/export.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url, locals }) => {
	const t = texts(locals.language);
	const year = askedYear(url);
	return download(
		costsCsv(getDb(), year, t),
		'text/csv; charset=utf-8',
		t.dataExport.fileNames.costs(year)
	);
};
