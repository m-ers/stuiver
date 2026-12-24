import { create as openFont } from 'fontkit';
import PDFDocument from 'pdfkit';
import type { InvoiceDocument } from '../../invoice-document.ts';
import { logoBox } from '../../logo.ts';
// The fonts travel inside the server, so the PDF looks the same on every machine and
// nothing is fetched from elsewhere. Figtree is licensed under the SIL Open Font
// License (see licenses/Figtree-OFL.txt).
import boldFont from './fonts/Figtree-Bold.ttf?inline';
import regularFont from './fonts/Figtree-Regular.ttf?inline';
import semiboldFont from './fonts/Figtree-SemiBold.ttf?inline';

const fontBytes = (dataUrl: string) =>
	Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');

/** Changes every text in a value, however deep it sits. */
function mapTexts<T>(value: T, change: (text: string) => string): T {
	if (typeof value === 'string') return change(value) as T;
	if (Array.isArray(value)) return value.map((item) => mapTexts(item, change)) as T;
	if (value !== null && typeof value === 'object') {
		return Object.fromEntries(
			Object.entries(value).map(([key, item]) => [key, mapTexts(item, change)])
		) as T;
	}
	return value;
}

/**
 * Text that was copied from a website or a document often holds signs that look like a
 * hyphen or a space but are not. The font has no letter for those, so they are written
 * as the plain sign they stand for; signs that cannot be seen at all are left out.
 */
const plain = (text: string) =>
	text
		.replace(/[\u2010\u2011]/g, '-')
		.replace(/[\t\u2000-\u200a\u202f\u205f\u3000]/g, ' ')
		.replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, '');

let fonts: { hasGlyphForCodePoint(codePoint: number): boolean }[] | undefined;

/**
 * The signs in an invoice that the PDF cannot show, such as emoji or Greek letters. They
 * would come out as empty boxes, so the invoice screen names them beforehand.
 */
export function unprintable(invoice: InvoiceDocument): string[] {
	fonts ??= [regularFont, semiboldFont, boldFont].map((font) => openFont(fontBytes(font)));
	const missing = new Set<string>();
	mapTexts(invoice, (text) => {
		for (const sign of plain(text)) {
			const codePoint = sign.codePointAt(0)!;
			// Line breaks and the like are not drawn, so they need no letter.
			if (codePoint < 32) continue;
			if (!fonts!.every((font) => font.hasGlyphForCodePoint(codePoint))) missing.add(sign);
		}
		return text;
	});
	return [...missing];
}

// A4 in points (1/72 inch).
const PAGE = { width: 595.28, height: 841.89 };
const EDGE = { side: 56, top: 56, bottom: 64 };
const LEFT = EDGE.side;
const RIGHT = PAGE.width - EDGE.side;
const WIDTH = RIGHT - LEFT;
/** Below this line nothing but the page number is printed. */
const FLOOR = PAGE.height - EDGE.bottom;

const INK = '#15262b';
const MUTED = '#56646a';
const RULE = '#d3dbda';
const HOUSE = '#07805b';

type Font = 'regular' | 'semibold' | 'bold';
type Style = { font?: Font; size?: number; color?: string };

export type PdfOptions = {
	/** The language of the texts as a BCP 47 tag, for programs that read the PDF aloud. */
	language: string;
	/** The moment the PDF is made. The same invoice at the same moment gives the same file. */
	createdAt: Date;
	/** "Pagina 1 van 2", printed when the invoice has more than one page. */
	pageLabel: (page: number, of: number) => string;
	/** The logo as a PNG or JPEG, when the invoice shows one. */
	logo?: Buffer;
};

/** A picture as it is drawn: a photo can say that it lies on its side. */
export function pictureSize(doc: PDFKit.PDFDocument, content: Buffer) {
	// The types of the library leave this one out.
	const { openImage } = doc as unknown as {
		openImage(source: Buffer): { width: number; height: number; orientation?: number };
	};
	const picture = openImage.call(doc, content);
	const turned = (picture.orientation ?? 1) > 4;
	return {
		picture,
		width: turned ? picture.height : picture.width,
		height: turned ? picture.width : picture.height
	};
}

/** Draws an invoice as an A4 PDF. */
export function renderInvoicePdf(document: InvoiceDocument, options: PdfOptions): Promise<Buffer> {
	const invoice = mapTexts(document, plain);
	return new Promise((resolve, reject) => {
		const doc = new PDFDocument({
			size: 'A4',
			// All positions are set here, so the library never breaks a page by itself.
			margin: 0,
			bufferPages: true,
			lang: options.language,
			displayTitle: true,
			// No default font: only the three below are used.
			font: '',
			info: {
				Title: `${invoice.title} ${invoice.number}`,
				Author: invoice.seller.name,
				Creator: 'Stuiver',
				Producer: 'Stuiver',
				CreationDate: options.createdAt,
				ModDate: options.createdAt
			}
		});
		const chunks: Buffer[] = [];
		doc.on('data', (chunk: Buffer) => chunks.push(chunk));
		doc.on('end', () => resolve(Buffer.concat(chunks)));
		doc.on('error', reject);

		try {
			doc.registerFont('regular', fontBytes(regularFont));
			doc.registerFont('semibold', fontBytes(semiboldFont));
			doc.registerFont('bold', fontBytes(boldFont));
			draw(doc, invoice, options);
			doc.end();
		} catch (error) {
			reject(error instanceof Error ? error : new Error(String(error)));
		}
	});
}

function draw(doc: PDFKit.PDFDocument, invoice: InvoiceDocument, options: PdfOptions): void {
	let current: Style = {};
	const use = (style: Style) => {
		current = style;
		const { font = 'regular', size = 10, color = INK } = style;
		return doc.font(font).fontSize(size).fillColor(color);
	};

	/** Text that may run over several lines. Gives the y just below it. */
	const block = (text: string, x: number, y: number, width: number, style: Style = {}, gap = 3) => {
		use(style).text(text, x, y, { width, lineGap: gap });
		return y + doc.heightOfString(text, { width, lineGap: gap });
	};
	const heightOf = (text: string, width: number, style: Style = {}, gap = 3) =>
		use(style).heightOfString(text, { width, lineGap: gap });
	/** One line of figures, ending at `right`. Digits all take the same width. */
	const figures = (text: string, right: number, y: number, style: Style = {}) => {
		const features = ['tnum'] as const;
		const width = use(style).widthOfString(text, { features: [...features] });
		doc.text(text, right - width, y, { lineBreak: false, features: [...features] });
	};
	const line = (y: number, color = RULE, weight = 0.6, from = LEFT, to = RIGHT) =>
		doc.moveTo(from, y).lineTo(to, y).lineWidth(weight).strokeColor(color).stroke();

	// A draft says so across the page, under everything else.
	const watermark = () => {
		if (!invoice.draft) return;
		const before = current;
		doc.save();
		doc.rotate(-32, { origin: [PAGE.width / 2, PAGE.height / 2] });
		use({ font: 'bold', size: 124, color: INK });
		doc.fillOpacity(0.055);
		doc.text(invoice.number, 0, PAGE.height / 2 - 78, {
			width: PAGE.width,
			align: 'center',
			lineBreak: false
		});
		doc.restore();
		// The font is not part of what `restore` brings back.
		use(before);
	};
	watermark();
	doc.on('pageAdded', watermark);

	// Your business: the name on the left, the details on the right.
	// The logo stands above the name, as large as fits in its box without being stretched.
	let nameTop = EDGE.top - 3;
	if (options.logo) {
		const { picture, width, height } = pictureSize(doc, options.logo);
		const box = logoBox(invoice.logoSize);
		const scale = Math.min(box.width / width, box.height / height);
		doc.image(picture as unknown as Buffer, LEFT, EDGE.top, {
			fit: [width * scale, height * scale]
		});
		nameTop = EDGE.top + height * scale + 7;
	}
	const nameBottom = block(invoice.seller.name, LEFT, nameTop, 250, {
		font: 'bold',
		size: 15
	});
	const detailStyle: Style = { size: 8.5, color: MUTED };
	let y = EDGE.top;
	for (const detail of invoice.seller.details) {
		use(detailStyle);
		doc.text(detail, RIGHT - 210, y, { width: 210, align: 'right', lineGap: 2 });
		y += doc.heightOfString(detail, { width: 210, lineGap: 2 }) + 1.5;
	}
	// The client, where the window of an envelope shows it.
	// With a logo the head is taller: the client stays in the window where it can.
	y = Math.max(148, y + 30, nameBottom + (options.logo ? 18 : 30));
	invoice.buyer.forEach((text, index) => {
		y = block(text, LEFT, y, 260, { font: index === 0 ? 'semibold' : 'regular', size: 10.5 }, 3.5);
	});

	// The title, with a short bar in the house colour above it.
	y = Math.max(y + 46, 268);
	doc.rect(LEFT, y - 14, 30, 3).fill(HOUSE);
	y = block(invoice.title, LEFT, y, WIDTH, { font: 'bold', size: 25 }, 0) + 12;

	// Number and dates side by side, four to a row.
	const perRow = 4;
	const factWidth = WIDTH / perRow;
	for (let start = 0; start < invoice.facts.length; start += perRow) {
		const row = invoice.facts.slice(start, start + perRow);
		let rowBottom = y;
		row.forEach((fact, index) => {
			const x = LEFT + index * factWidth;
			// The last fact of a row may use what is left of the width: a reference can be long.
			const width = index === row.length - 1 ? RIGHT - x : factWidth - 14;
			const labelBottom = block(fact.label, x, y, width, { size: 8.5, color: MUTED }, 0);
			const bottom = block(fact.value, x, labelBottom + 2, width, { font: 'semibold', size: 10.5 });
			rowBottom = Math.max(rowBottom, bottom);
		});
		y = rowBottom + 10;
	}

	// The lines. Figures sit in columns from the right; the description takes the rest.
	const amountRight = RIGHT;
	const vatRight = amountRight - 86;
	const priceRight = invoice.columns.vat === null ? vatRight : vatRight - 54;
	const quantityRight = priceRight - 82;
	const descriptionWidth = quantityRight - 52 - LEFT;
	const cell: Style = { size: 10 };

	const tableHead = () => {
		const head: Style = { size: 8.5, color: MUTED };
		use(head).text(invoice.columns.description, LEFT, y, { lineBreak: false });
		figures(invoice.columns.quantity, quantityRight, y, head);
		figures(invoice.columns.unitPrice, priceRight, y, head);
		if (invoice.columns.vat !== null) figures(invoice.columns.vat, vatRight, y, head);
		figures(invoice.columns.amount, amountRight, y, head);
		y += 17;
		line(y, INK, 0.9);
	};
	const nextPage = () => {
		doc.addPage();
		y = EDGE.top;
	};

	y += 18;
	tableHead();
	for (const row of invoice.rows) {
		const text = heightOf(row.description, descriptionWidth, cell, 2.5);
		const small: Style = { size: 8.5, color: MUTED };
		const period = row.period ? heightOf(row.period, descriptionWidth, small, 2) : 0;
		const height = text + period + 17;
		if (y + height > FLOOR) {
			nextPage();
			tableHead();
		}
		block(row.description, LEFT, y + 9, descriptionWidth, cell, 2.5);
		if (row.period) block(row.period, LEFT, y + 9 + text, descriptionWidth, small, 2);
		figures(row.quantity, quantityRight, y + 9, cell);
		figures(row.unitPrice, priceRight, y + 9, cell);
		if (invoice.columns.vat !== null) figures(row.vat, vatRight, y + 9, cell);
		figures(row.amount, amountRight, y + 9, cell);
		y += height;
		line(y);
	}

	// The totals stay together, under the amounts.
	const totalsLeft = RIGHT - 236;
	const totalsHeight = invoice.totals.length * 19 + 22;
	if (y + totalsHeight > FLOOR) nextPage();
	y += 12;
	for (const total of invoice.totals) {
		if (total.strong) {
			y += 5;
			line(y, INK, 0.9, totalsLeft);
			y += 9;
			use({ font: 'semibold', size: 12 }).text(total.label, totalsLeft, y, { lineBreak: false });
			figures(total.value, RIGHT, y, { font: 'bold', size: 12 });
			y += 22;
		} else {
			use({ size: 10, color: MUTED }).text(total.label, totalsLeft, y, { lineBreak: false });
			figures(total.value, RIGHT, y, cell);
			y += 19;
		}
	}

	// What the law asks to mention, your own note and how to pay.
	y += 22;
	const remarkWidth = 372;
	for (const remark of invoice.remarks) {
		// Line by line as it was typed, so that a long note can run on to the next page.
		for (const typed of remark.split('\n')) {
			// An empty line keeps its height.
			const text = typed.trim() === '' ? ' ' : typed;
			if (y + heightOf(text, remarkWidth, cell, 3.5) > FLOOR) nextPage();
			y = block(text, LEFT, y, remarkWidth, cell, 3.5);
		}
		y += 9;
	}

	// More than one page: every page says which invoice it belongs to and where it stands.
	const pages = doc.bufferedPageRange().count;
	if (pages > 1) {
		const small: Style = { size: 8.5, color: MUTED };
		for (let page = 0; page < pages; page++) {
			doc.switchToPage(page);
			const footY = PAGE.height - 40;
			use(small).text(`${invoice.title} ${invoice.number}`, LEFT, footY, { lineBreak: false });
			figures(options.pageLabel(page + 1, pages), RIGHT, footY, small);
		}
	}
}
