import { error } from '@sveltejs/kit';
import { texts } from '#lib/i18n/index.ts';
import { MAX_LOGO_BYTES, parseLogoSize } from '#lib/logo.ts';
import { getDb } from '#lib/server/db.ts';
import { exampleInvoice } from '#lib/server/example-invoice.ts';
import { checkLogo, currentLogoId, getLogo } from '#lib/server/logo.ts';
import { renderInvoicePdf } from '#lib/server/pdf/invoice-pdf.ts';
import type { RequestHandler } from './$types';

/** The example invoice as a PDF. Nothing is saved. */
async function example(language: App.Locals['language'], size: number, logo?: Buffer) {
	const t = texts(language);
	const pdf = await renderInvoicePdf(
		{ ...exampleInvoice(getDb(), t), logoSize: size },
		{ language: t.locale, createdAt: new Date(), pageLabel: t.invoiceDocument.page, logo }
	);
	return new Response(new Uint8Array(pdf), {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Disposition': `attachment; filename="${t.logo.fileName}"`
		}
	});
}

const saved = () => {
	const db = getDb();
	const id = currentLogoId(db);
	return id === null ? undefined : getLogo(db, id)!.content;
};

export const GET: RequestHandler = ({ locals, url }) =>
	example(locals.language, parseLogoSize(url.searchParams.get('size')), saved());

/** With a file that was chosen and not saved yet. */
export const POST: RequestHandler = async ({ locals, request }) => {
	const data = await request.formData();
	const file = data.get('logo');
	if (!(file instanceof File) || file.size > MAX_LOGO_BYTES) error(400);
	const logo = checkLogo(Buffer.from(await file.arrayBuffer()));
	if (typeof logo === 'string') error(400);
	return example(locals.language, parseLogoSize(data.get('size')), logo.content);
};
