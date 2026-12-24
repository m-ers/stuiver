import type Database from 'better-sqlite3';
import PDFDocument from 'pdfkit';
import { crc32, inflateSync } from 'node:zlib';
import {
	LOGO_SIZE,
	MAX_LOGO_BYTES,
	MAX_LOGO_SIDE,
	type LogoProblem,
	type LogoType
} from '../logo.ts';
import { pictureSize } from './pdf/invoice-pdf.ts';

/*
  The logo goes into every invoice PDF, so a file that the PDF cannot be drawn with must
  never be kept. The browser draws what was chosen anew before sending it; these checks are
  for whatever arrives all the same.
*/

export type Logo = { type: LogoType; content: Buffer };

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** Samples per pixel of each kind of PNG: grey, colour, palette, and the two with alpha. */
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

const tooManyPixels = (width: number, height: number) =>
	width > MAX_LOGO_SIDE || height > MAX_LOGO_SIDE;

/** Only the plain kind of PNG: 8 bits, not interlaced, every part whole. */
function checkPng(file: Buffer): LogoProblem | null {
	let at = PNG_SIGNATURE.length;
	let header: Buffer | undefined;
	let palette = false;
	let ended = false;
	const data: Buffer[] = [];
	while (!ended) {
		if (at + 12 > file.length) return 'broken';
		const length = file.readUInt32BE(at);
		const end = at + 12 + length;
		if (end > file.length) return 'broken';
		const name = file.toString('latin1', at + 4, at + 8);
		const body = file.subarray(at + 8, end - 4);
		if (crc32(file.subarray(at + 4, end - 4)) !== file.readUInt32BE(end - 4)) return 'broken';
		if (!header) {
			if (name !== 'IHDR' || length !== 13) return 'broken';
			header = body;
		} else if (name === 'IHDR') return 'broken';
		else if (name === 'PLTE') palette = true;
		else if (name === 'IDAT') data.push(body);
		else if (name === 'IEND') ended = true;
		at = end;
	}
	if (!header) return 'broken';
	const width = header.readUInt32BE(0);
	const height = header.readUInt32BE(4);
	const [depth, colour, compression, filter, interlace] = header.subarray(8);
	if (width === 0 || height === 0) return 'broken';
	if (tooManyPixels(width, height)) return 'too-many-pixels';
	const channels = CHANNELS[colour!];
	if (!channels || depth !== 8 || compression || filter || interlace) return 'wrong-type';
	if (colour === 3 && !palette) return 'broken';
	// Each row starts with a byte that says how it was filtered.
	const row = 1 + width * channels;
	try {
		// No further than the size allows: a small file can unpack into a very large one.
		const pixels = inflateSync(Buffer.concat(data), { maxOutputLength: row * height });
		if (pixels.length !== row * height) return 'broken';
		for (let y = 0; y < height; y++) if (pixels[y * row]! > 4) return 'broken';
	} catch {
		return 'broken';
	}
	return null;
}

/** The size stands in the first frame header of a JPEG. */
function checkJpeg(file: Buffer): LogoProblem | null {
	let at = 2;
	while (at + 4 <= file.length) {
		if (file[at] !== 0xff) return 'broken';
		const marker = file[at + 1]!;
		// Filling between parts.
		if (marker === 0xff) {
			at++;
			continue;
		}
		const length = file.readUInt16BE(at + 2);
		// Baseline, extended and progressive: what browsers and PDF readers show.
		if (marker >= 0xc0 && marker <= 0xc2) {
			if (at + 10 > file.length) return 'broken';
			const precision = file[at + 4];
			const height = file.readUInt16BE(at + 5);
			const width = file.readUInt16BE(at + 7);
			const colours = file[at + 9];
			if (width === 0 || height === 0) return 'broken';
			if (tooManyPixels(width, height)) return 'too-many-pixels';
			if (precision !== 8 || (colours !== 1 && colours !== 3)) return 'wrong-type';
			// A file that was cut off has no end.
			return file.lastIndexOf(Buffer.from([0xff, 0xd9])) > at ? null : 'broken';
		}
		if (marker === 0xda || length < 2) return 'broken';
		at += 2 + length;
	}
	return 'broken';
}

/** Checks a file by its content, whatever its name says. */
export function checkLogo(content: Buffer): Logo | LogoProblem {
	if (content.length > MAX_LOGO_BYTES) return 'too-large';
	const png = content.subarray(0, 8).equals(PNG_SIGNATURE);
	if (!png && !(content[0] === 0xff && content[1] === 0xd8)) return 'wrong-type';
	const problem = png ? checkPng(content) : checkJpeg(content);
	if (problem) return problem;
	// And the library that draws the invoices has to take it.
	try {
		const trial = new PDFDocument({ autoFirstPage: true });
		trial.image(content, 0, 0, { fit: [10, 10] });
		trial.end();
	} catch {
		return 'broken';
	}
	return { type: png ? 'image/png' : 'image/jpeg', content };
}

export const currentLogoId = (db: Database.Database): number | null => currentLogo(db)?.id ?? null;

/** The logo of new invoices, and how large it is printed. */
export const currentLogo = (db: Database.Database): { id: number; size: number } | undefined =>
	db.prepare('SELECT id, size FROM logo WHERE current = 1').get() as
		{ id: number; size: number } | undefined;

export const getLogo = (db: Database.Database, id: number): Logo | undefined =>
	db.prepare('SELECT type, content FROM logo WHERE id = ?').get(id) as Logo | undefined;

/** The width and height of a kept logo, turned as it is printed. */
export function logoShape(logo: Logo): { width: number; height: number } {
	return pictureSize(new PDFDocument({ autoFirstPage: false }), logo.content);
}

/** Changes how large the current logo is printed. Issued invoices keep their own size. */
export function setLogoSize(db: Database.Database, size: number): void {
	db.prepare('UPDATE logo SET size = ? WHERE current = 1').run(size);
}

/**
 * Sets the logo of new invoices, or takes it away with null. An earlier logo stays as long
 * as an issued invoice shows it.
 */
export function setLogo(db: Database.Database, logo: Logo | null, size = LOGO_SIZE.standard): void {
	db.transaction(() => {
		db.prepare('UPDATE logo SET current = 0 WHERE current = 1').run();
		if (logo) {
			db.prepare('INSERT INTO logo (type, content, size, current) VALUES (?, ?, ?, 1)').run(
				logo.type,
				logo.content,
				size
			);
		}
		db.prepare(
			`DELETE FROM logo WHERE current = 0 AND id NOT IN (
				SELECT json_extract(seller, '$.logoId') FROM invoice
				WHERE json_extract(seller, '$.logoId') IS NOT NULL)`
		).run();
	}).immediate();
}
