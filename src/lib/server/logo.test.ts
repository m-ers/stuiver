import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { nl } from '../i18n/nl.ts';
import { invoiceDocument } from '../invoice-document.ts';
import { png } from '../logo-samples.ts';
import { largestSize, logoBox, MAX_LOGO_BYTES, parseLogoSize } from '../logo.ts';
import { sample, sampleLines } from './invoice-samples.ts';
import { invoicePdf } from './invoice-files.ts';
import { getInvoice, updateInvoice } from './invoices.ts';
import {
	checkLogo,
	currentLogo,
	currentLogoId,
	getLogo,
	logoShape,
	setLogo,
	setLogoSize,
	type Logo
} from './logo.ts';

const logo = (width: number, height: number) => checkLogo(png(width, height)) as Logo;
const jpeg = (width: number, height: number) =>
	Buffer.from([
		...[0xff, 0xd8, 0xff, 0xc0, 0, 17, 8],
		...[height >> 8, height & 255, width >> 8, width & 255],
		...[3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]
	]);

describe('checking a logo', () => {
	it('takes a PNG and a JPEG by their content', () => {
		expect(checkLogo(png(300, 100))).toMatchObject({ type: 'image/png' });
		expect(checkLogo(jpeg(300, 100))).toMatchObject({ type: 'image/jpeg' });
	});

	it('refuses everything else, SVG and HTML included', () => {
		for (const text of ['<svg xmlns="http://www.w3.org/2000/svg"/>', '<html>', 'GIF89a', '']) {
			expect(checkLogo(Buffer.from(text)), text).toBe('wrong-type');
		}
	});

	it('limits size and pixels', () => {
		expect(checkLogo(Buffer.alloc(MAX_LOGO_BYTES + 1))).toBe('too-large');
		expect(checkLogo(png(2001, 1))).toBe('too-many-pixels');
		expect(checkLogo(jpeg(10, 2001))).toBe('too-many-pixels');
	});

	it('refuses what the PDF could choke on', () => {
		const whole = png(20, 20);
		expect(checkLogo(whole.subarray(0, whole.length - 20))).toBe('broken');
		const damaged = Buffer.from(whole);
		damaged[45]! ^= 1;
		expect(checkLogo(damaged)).toBe('broken');
		// A small file that unpacks into a large one.
		expect(checkLogo(png(1, 1, { unpacked: 50_000_000 }))).toBe('broken');
		expect(checkLogo(png(4, 4, { interlace: 1 }))).toBe('wrong-type');
		expect(checkLogo(jpeg(10, 10).subarray(0, -2))).toBe('broken');
		expect(checkLogo(Buffer.from([0xff, 0xd8, 0, 0, 0, 0]))).toBe('broken');
	});
});

/**
 * With STUIVER_PDF_SAMPLES=/some/folder the PDFs of these tests are written there, to look
 * at them.
 */
const keep = (name: string, pdf: Buffer) => {
	const folder = process.env.STUIVER_PDF_SAMPLES;
	if (!folder) return;
	mkdirSync(folder, { recursive: true });
	writeFileSync(join(folder, `${name}.pdf`), pdf);
};

const isDrawn = (pdf: Buffer) => pdf.toString('latin1').includes('/Subtype /Image');

/** The width and height in points that the picture of a PDF is drawn at. */
function drawnSize(pdf: Buffer): [number, number] {
	const text = pdf.toString('latin1');
	for (const [, stream] of text.matchAll(/stream\n([\s\S]*?)\nendstream/g)) {
		let content: string;
		try {
			content = inflateSync(Buffer.from(stream!, 'latin1')).toString('latin1');
		} catch {
			continue;
		}
		const placed = /([\d.]+) 0 0 -([\d.]+) [\d.]+ [\d.]+ cm\s+\/I\d+ Do/.exec(content);
		if (placed) return [Number(placed[1]), Number(placed[2])];
	}
	throw new Error('no picture');
}

describe('the size of the logo', () => {
	it('scales the standard box and stops at the largest one', () => {
		expect(logoBox(100)).toEqual({ width: 180, height: 48 });
		expect(logoBox(50)).toEqual({ width: 90, height: 24 });
		expect(logoBox(175)).toEqual({ width: 250, height: 84 });
	});

	it('ends the slider where a shape grows no further', () => {
		// Wide: 180 of 250 points. Tall and square: 48 of 84.
		expect(largestSize(1200, 150)).toBe(138);
		expect(largestSize(100, 400)).toBe(175);
		expect(largestSize(300, 300)).toBe(175);
	});

	it('keeps a size from a form within its limits', () => {
		expect([null, '', 'groot', '10', '999', '120'].map(parseLogoSize)).toEqual([
			100, 100, 100, 50, 175, 120
		]);
	});

	it('is kept with the logo and read back in its shape', () => {
		const { db } = sample();
		setLogo(db, logo(300, 100));
		expect(currentLogo(db)!.size).toBe(100);
		setLogoSize(db, 130);
		expect(currentLogo(db)!.size).toBe(130);
		expect(logoShape(getLogo(db, currentLogoId(db)!)!)).toMatchObject({ width: 300, height: 100 });
	});

	it('is printed in proportion at both ends, on one page', async () => {
		for (const [name, width, height, size, expected] of [
			['wide', 1200, 150, 50, [90, 11.25]],
			['wide', 1200, 150, 175, [250, 31.25]],
			['tall', 100, 400, 50, [6, 24]],
			['tall', 100, 400, 175, [21, 84]],
			['square', 300, 300, 50, [24, 24]],
			['square', 300, 300, 175, [84, 84]]
		] as const) {
			const { db, issued } = sample();
			setLogo(db, logo(width, height), size);
			const { pdf } = await invoicePdf(db, issued(sampleLines), nl);
			keep(`logo-${name}-${size}`, pdf);
			expect(drawnSize(pdf), `${name} at ${size}%`).toEqual(expected);
			expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
		}
	});

	it('of an issued invoice stays until that invoice is changed', async () => {
		const { db, draft, issued } = sample();
		setLogo(db, logo(300, 300));
		const invoice = issued(sampleLines);
		const concept = draft(sampleLines);
		const first = (await invoicePdf(db, invoice, nl)).pdf;
		setLogoSize(db, 150);
		expect(invoiceDocument(getInvoice(db, invoice.id)!, nl).logoSize).toBe(100);
		expect(invoiceDocument(getInvoice(db, concept)!, nl).logoSize).toBe(150);
		expect((await invoicePdf(db, getInvoice(db, invoice.id)!, nl)).pdf.equals(first)).toBe(true);

		const { clientId, invoiceDate, deliveryDate, reference, note, lines } = invoice;
		const input = { clientId, invoiceDate, deliveryDate, reference, note, lines };
		expect(updateInvoice(db, invoice.id, input)).toEqual({ ok: true });
		expect(invoiceDocument(getInvoice(db, invoice.id)!, nl).logoSize).toBe(150);
		const changed = (await invoicePdf(db, getInvoice(db, invoice.id)!, nl)).pdf;
		expect(drawnSize(changed)).toEqual([72, 72]);
	});
});

describe('the logo on invoices', () => {
	it('is drawn wide or tall, with see-through parts, on one page', async () => {
		for (const [name, width, height] of [
			['wide', 1200, 150],
			['tall', 100, 400],
			['square', 300, 300]
		] as const) {
			const { db, issued } = sample();
			setLogo(db, logo(width, height));
			const invoice = issued(sampleLines);
			expect(invoiceDocument(invoice, nl).logo).toBe(currentLogoId(db));
			const { pdf } = await invoicePdf(db, invoice, nl);
			keep(`logo-${name}`, pdf);
			expect(isDrawn(pdf)).toBe(true);
			// The mask that keeps see-through parts see-through.
			expect(pdf.toString('latin1')).toContain('/SMask');
			expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
		}
	});

	it('leaves a kept PDF as it is, and follows the company details on a change', async () => {
		const { db, issued } = sample();
		const before = issued(sampleLines);
		const first = (await invoicePdf(db, before, nl)).pdf;
		expect(isDrawn(first)).toBe(false);

		setLogo(db, logo(300, 100));
		const old = currentLogoId(db)!;
		// An issued invoice does not take on a new logo by itself.
		expect(getInvoice(db, before.id)!.seller).not.toHaveProperty('logoId');
		expect((await invoicePdf(db, getInvoice(db, before.id)!, nl)).pdf.equals(first)).toBe(true);

		const { clientId, invoiceDate, deliveryDate, reference, note, lines } = before;
		const input = { clientId, invoiceDate, deliveryDate, reference, note, lines };
		expect(updateInvoice(db, before.id, input)).toEqual({ ok: true });
		expect(getInvoice(db, before.id)!.seller.logoId).toBe(old);
		const changed = (await invoicePdf(db, getInvoice(db, before.id)!, nl)).pdf;
		expect(isDrawn(changed)).toBe(true);

		// Replaced and removed: what an invoice shows stays.
		setLogo(db, logo(100, 100));
		const unused = currentLogoId(db)!;
		setLogo(db, null);
		expect(currentLogoId(db)).toBeNull();
		expect(getLogo(db, old)).toBeDefined();
		expect(getLogo(db, unused)).toBeUndefined();
		expect((await invoicePdf(db, getInvoice(db, before.id)!, nl)).pdf.equals(changed)).toBe(true);
	});
});
