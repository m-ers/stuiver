import type Database from 'better-sqlite3';
import type { Texts } from '../i18n/index.ts';
import { invoiceDocument } from '../invoice-document.ts';
import type { Invoice } from '../invoice.ts';
import { storePdf, storedPdf } from './invoices.ts';
import { getLogo } from './logo.ts';
import { renderInvoicePdf } from './pdf/invoice-pdf.ts';

/**
 * The PDF of an invoice and the name to save it under.
 *
 * The PDF of an issued invoice is drawn once and then kept: every later request gets
 * that same file, also after Stuiver is updated or your details change. Changing the
 * invoice itself gives it a new PDF; the earlier ones stay, because an invoice has to be
 * kept as it was sent. A draft is drawn anew each time and never kept.
 */
export async function invoicePdf(
	db: Database.Database,
	invoice: Invoice,
	t: Texts
): Promise<{ pdf: Buffer; fileName: string }> {
	const document = invoiceDocument(invoice, t);
	const issued = invoice.status === 'issued';
	const kept = issued ? storedPdf(db, invoice.id, invoice.revision) : undefined;
	if (kept) return { pdf: kept, fileName: document.fileName };

	const drawn = await renderInvoicePdf(document, {
		language: t.locale,
		createdAt: new Date(),
		logo: document.logo === null ? undefined : getLogo(db, document.logo)?.content,
		pageLabel: t.invoiceDocument.page
	});
	if (!issued) return { pdf: drawn, fileName: document.fileName };
	// Kept only when the invoice still is as it was drawn. Of two requests at once,
	// whichever was stored first is the one.
	storePdf(db, invoice.id, invoice.revision, drawn);
	return {
		pdf: storedPdf(db, invoice.id, invoice.revision) ?? drawn,
		fileName: document.fileName
	};
}

/**
 * The PDF of an issued invoice as it was before a change, with a name that tells it
 * apart from the invoice as it is now.
 */
export function earlierInvoicePdf(
	db: Database.Database,
	invoice: Invoice,
	revision: number,
	t: Texts
): { pdf: Buffer; fileName: string } | undefined {
	if (invoice.status !== 'issued' || revision >= invoice.revision) return undefined;
	const pdf = storedPdf(db, invoice.id, revision);
	if (!pdf) return undefined;
	const { fileName } = invoiceDocument(invoice, t);
	return { pdf, fileName: fileName.replace(/\.pdf$/, ` (${t.invoices.earlierVersion}).pdf`) };
}
