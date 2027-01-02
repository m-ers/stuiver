import { redirect } from '@sveltejs/kit';
import { Readable } from 'node:stream';
import { todayInTheNetherlands } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { backupFile } from '#lib/server/backup.ts';
import { dataDir, getDb } from '#lib/server/db.ts';
import { diskProblem } from '#lib/server/disk.ts';
import { download } from '#lib/server/download.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => {
	const t = texts(locals.language);
	let backup: ReturnType<typeof backupFile>;
	try {
		backup = backupFile(getDb(), dataDir);
	} catch (error) {
		// It is written to the disk first, and that needs room for a second copy.
		const problem = diskProblem(error);
		if (!problem) throw error;
		console.error('Stuiver could not write a backup to download.', error);
		redirect(303, `/settings/data?disk=${problem}`);
	}
	const { size, stream } = backup;
	const response = download(
		Readable.toWeb(stream) as ReadableStream<Uint8Array>,
		'application/vnd.sqlite3',
		t.dataExport.backupFileName(todayInTheNetherlands())
	);
	// With the size known, a download that breaks off is not taken for a whole one.
	response.headers.set('Content-Length', String(size));
	return response;
};
