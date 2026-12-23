/**
 * Invoice numbers look like "2026-0001": the year, then a number that counts up within
 * that year. Every year is its own series.
 *
 * "Gebruik opeenvolgende nummers voor uw facturen, met 1 of meer reeksen. Elk
 * factuurnummer mag maar 1 keer voorkomen."
 * Source: Belastingdienst, "Aan welke eisen moeten facturen voldoen voor uw
 * btw-administratie?" (read 23 December 2026),
 * https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/zakelijk/btw/administratie_bijhouden/facturen_maken/factuureisen/factuureisen
 */

// Nine digits: far more invoices than one person sends in a year.
const MAX_SEQUENCE = 999_999_999;

export function formatInvoiceNumber(year: number, sequence: number): string {
	if (!Number.isInteger(year) || year < 1000 || year > 9999) {
		throw new RangeError(`Not a year: ${year}`);
	}
	if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence > MAX_SEQUENCE) {
		throw new RangeError(`Not an invoice sequence: ${sequence}`);
	}
	return `${year}-${String(sequence).padStart(4, '0')}`;
}

/** Reads an invoice number back. Gives null for anything formatInvoiceNumber would not write. */
export function parseInvoiceNumber(number: string): { year: number; sequence: number } | null {
	const match = /^(\d{4})-(\d{4,9})$/.exec(number);
	if (!match) return null;
	const year = Number(match[1]);
	const sequence = Number(match[2]);
	if (year < 1000 || sequence < 1 || formatInvoiceNumber(year, sequence) !== number) return null;
	return { year, sequence };
}

/**
 * The number for the next invoice of a year: one more than the highest number already
 * used in that year, so the series has no gaps as long as numbers are only handed out
 * this way. `used` may hold the numbers of other years as well. It throws on a number it
 * cannot read: skipping that one could hand out a number that is already taken.
 */
export function nextInvoiceNumber(year: number, used: Iterable<string>): string {
	let highest = 0;
	for (const number of used) {
		const parsed = parseInvoiceNumber(number);
		if (!parsed) throw new RangeError(`Not an invoice number: "${number}"`);
		if (parsed.year === year && parsed.sequence > highest) highest = parsed.sequence;
	}
	return formatInvoiceNumber(year, highest + 1);
}
