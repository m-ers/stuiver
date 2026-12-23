import { error } from '@sveltejs/kit';
import { texts } from '#lib/i18n/index.ts';
import { getDb } from '#lib/server/db.ts';
import { earlierInvoicePdf, invoicePdf } from '#lib/server/invoice-files.ts';
import { getInvoice } from '#lib/server/invoices.ts';
import { parseId } from '#lib/server/params.ts';
import type { RequestHandler } from './$types';

/**
 * The invoice as a PDF, shown in the browser and saved under a name that says what it
 * is. With `?revision=` it is the PDF that was kept from before a change.
 */
export const GET: RequestHandler = async ({ params, locals, url }) => {
	const db = getDb();
	const t = texts(locals.language);
	const id = parseId(params.id);
	const invoice = id === null ? undefined : getInvoice(db, id);
	if (!invoice) error(404);

	const asked = url.searchParams.get('revision');
	const revision = asked === null ? null : parseId(asked);
	if (asked !== null && revision === null) error(404);
	const file =
		revision === null || revision === invoice.revision
			? await invoicePdf(db, invoice, t)
			: earlierInvoicePdf(db, invoice, revision, t);
	if (!file) error(404);

	const { pdf, fileName } = file;
	// A name for old browsers without odd characters, and the full name for the rest.
	const plainName = fileName.replace(/[^\x20-\x7e]|["\\]/g, '_');
	return new Response(new Uint8Array(pdf), {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Length': String(pdf.length),
			'Content-Disposition': `inline; filename="${plainName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
		}
	});
};
