import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { nl } from '../../i18n/nl.ts';
import { invoiceDocument, type InvoiceDocument } from '../../invoice-document.ts';
import { sample, sampleLines } from '../invoice-samples.ts';
import { renderInvoicePdf, unprintable } from './invoice-pdf.ts';

const options = {
	language: nl.locale,
	createdAt: new Date('2027-01-04T09:30:00Z'),
	pageLabel: nl.invoiceDocument.page
};

/**
 * To look at the result while working on the layout, run
 *   STUIVER_PDF_SAMPLES=/some/folder npx vitest run src/lib/server/pdf
 * and the PDFs made by these tests are written to that folder.
 */
function keep(name: string, pdf: Buffer): void {
	const folder = process.env.STUIVER_PDF_SAMPLES;
	if (!folder) return;
	mkdirSync(folder, { recursive: true });
	writeFileSync(join(folder, `${name}.pdf`), pdf);
}

const pageCount = (pdf: Buffer) => pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length ?? 0;

async function render(name: string, document: InvoiceDocument): Promise<Buffer> {
	const pdf = await renderInvoicePdf(document, options);
	keep(name, pdf);
	return pdf;
}

describe('renderInvoicePdf', () => {
	it('makes a PDF of one page for an ordinary invoice', async () => {
		const { issued } = sample();
		const pdf = await render('invoice', invoiceDocument(issued(), nl));
		expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
		expect(pdf.subarray(-6).toString('latin1')).toContain('%%EOF');
		expect(pageCount(pdf)).toBe(1);
		// The fonts are inside the file: nothing has to be installed to read it.
		expect(pdf.toString('latin1')).toContain('Figtree');
	});

	it('gives the same file for the same invoice, byte for byte', async () => {
		const { issued } = sample();
		const document = invoiceDocument(issued(), nl);
		const first = await renderInvoicePdf(document, options);
		const second = await renderInvoicePdf(document, options);
		expect(first.equals(second)).toBe(true);
	});

	it('carries a long invoice over to more pages', async () => {
		const { issued } = sample();
		const lines = Array.from({ length: 60 }, (_, index) => ({
			...sampleLines[1]!,
			description: `Werkzaamheden week ${index + 1}`
		}));
		const pdf = await render('invoice-long', invoiceDocument(issued(lines), nl));
		expect(pageCount(pdf)).toBeGreaterThan(1);
	});

	it('copes with long names, long descriptions and a long note', async () => {
		const long = 'Een uitzonderlijk lange naam die maar door blijft gaan '.repeat(3).trim();
		const { issued } = sample({ name: long }, { name: long, contact: long });
		const lines = [
			{
				...sampleLines[0]!,
				description: `${'Omschrijving met veel woorden. '.repeat(12)}\n- eerste punt\n- tweede punt`
			},
			{ ...sampleLines[1]!, description: 'Zonderspatiesenmetheelveeltekens'.repeat(8) }
		];
		const invoice = issued(lines, {
			reference: 'Inkoopordernummer 2027/000123/ABC, afdeling facilitair',
			note: 'Bedankt voor de opdracht.\n\n'.concat('Dit is een lange opmerking. '.repeat(20))
		});
		const pdf = await render('invoice-long-texts', invoiceDocument(invoice, nl));
		expect(pageCount(pdf)).toBeGreaterThanOrEqual(1);
	});

	it('lets a note that is longer than a page run on to the next one', async () => {
		const { issued } = sample();
		const note = Array.from(
			{ length: 70 },
			(_, index) => `Afspraak ${index + 1}: ${'levering volgens offerte. '.repeat(3).trim()}`
		).join('\n');
		const pdf = await render('invoice-long-note', invoiceDocument(issued(undefined, { note }), nl));
		expect(pageCount(pdf)).toBeGreaterThan(1);
	});

	it('draws a draft of more than one page', async () => {
		const { draft, invoice } = sample();
		const lines = Array.from({ length: 60 }, (_, index) => ({
			...sampleLines[1]!,
			description: `Werkzaamheden week ${index + 1}`
		}));
		const pdf = await render('draft-long', invoiceDocument(invoice(draft(lines)), nl));
		expect(pageCount(pdf)).toBeGreaterThan(1);
	});

	it('draws a draft, a credit note and an invoice without VAT', async () => {
		const standard = sample();
		const draft = standard.invoice(standard.draft(undefined, { reference: 'Order 4411' }));
		expect(pageCount(await render('draft', invoiceDocument(draft, nl)))).toBe(1);

		const invoice = standard.issued();
		const credit = standard.creditNote(invoice.id);
		expect(pageCount(await render('credit-note', invoiceDocument(credit, nl)))).toBe(1);

		const kor = sample({ vatScheme: 'kor', vatId: '' });
		expect(pageCount(await render('kor', invoiceDocument(kor.issued(), nl)))).toBe(1);

		const reversed = [sampleLines[0]!, { ...sampleLines[1]!, vat: 'reverse-high' as const }];
		const pdf = await render('reversed', invoiceDocument(standard.issued(reversed), nl));
		expect(pageCount(pdf)).toBe(1);
	});
});

describe('unprintable', () => {
	const documentWith = (description: string, note = '') => {
		const { issued } = sample();
		return invoiceDocument(issued([{ ...sampleLines[0]!, description }], { note }), nl);
	};

	it('finds nothing in ordinary Dutch text', () => {
		expect(
			unprintable(documentWith('Café-bezoek: crème brûlée à € 7,50 – “proeverij” ½ portie'))
		).toEqual([]);
	});

	it('takes signs that only look like a hyphen or a space for what they stand for', async () => {
		// A hyphen that does not break, a narrow space, a tab and a sign that cannot be seen.
		const document = documentWith('E\u2011mail\u202fsupport\tper\u200b uur', 'Regel 1\nRegel 2');
		expect(unprintable(document)).toEqual([]);
		const plain = documentWith('E-mail support per uur', 'Regel 1\nRegel 2');
		const drawn = await renderInvoicePdf(document, options);
		expect(drawn.equals(await renderInvoicePdf(plain, options))).toBe(true);
	});

	it('names the signs the font has no letter for, each once', () => {
		expect(unprintable(documentWith('Logo 😀 en 😀 nog een', 'Ελ'))).toEqual(['😀', 'Ε', 'λ']);
	});
});
