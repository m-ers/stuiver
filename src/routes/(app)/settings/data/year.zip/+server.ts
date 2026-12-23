import { texts } from '#lib/i18n/index.ts';
import { getDb } from '#lib/server/db.ts';
import { askedYear, download } from '#lib/server/download.ts';
import { yearFiles } from '#lib/server/export.ts';
import { zipChunks } from '#lib/server/zip.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url, locals }) => {
	const t = texts(locals.language);
	const year = askedYear(url);
	const chunks = zipChunks(yearFiles(getDb(), year, t));
	// Each piece is made when the browser is ready for it. Something going wrong halfway
	// breaks off the download, so a part is never taken for the whole.
	const body = new ReadableStream<Uint8Array>({
		async pull(controller) {
			const { value, done } = await chunks.next();
			if (done) controller.close();
			else controller.enqueue(new Uint8Array(value));
		},
		async cancel() {
			await chunks.return(undefined);
		}
	});
	return download(body, 'application/zip', t.dataExport.zipFileName(year));
};
