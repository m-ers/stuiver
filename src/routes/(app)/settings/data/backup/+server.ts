import { Readable } from 'node:stream';
import { todayInTheNetherlands } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { backupFile } from '#lib/server/backup.ts';
import { dataDir, getDb } from '#lib/server/db.ts';
import { download } from '#lib/server/download.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => {
	const t = texts(locals.language);
	const { size, stream } = backupFile(getDb(), dataDir);
	const response = download(
		Readable.toWeb(stream) as ReadableStream<Uint8Array>,
		'application/vnd.sqlite3',
		t.dataExport.backupFileName(todayInTheNetherlands())
	);
	// With the size known, a download that breaks off is not taken for a whole one.
	response.headers.set('Content-Length', String(size));
	return response;
};
