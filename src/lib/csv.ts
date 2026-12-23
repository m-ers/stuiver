import type { Cents } from './money.ts';

/**
 * CSV as a spreadsheet with Dutch settings opens it: a semicolon between the fields,
 * because the comma stands before the cents, lines ending in CR LF, and a byte order mark
 * so that Excel reads the file as UTF-8 and keeps letters such as "é".
 */

/** Text, an amount in cents, or nothing. */
export type CsvCell = string | { cents: Cents } | null;

/** An amount without euro sign or grouping, "-1234,56", which a spreadsheet can add up. */
function amount(cents: Cents): string {
	const digits = String(Math.abs(cents)).padStart(3, '0');
	return `${cents < 0 ? '-' : ''}${digits.slice(0, -2)},${digits.slice(-2)}`;
}

function field(cell: CsvCell): string {
	if (cell === null) return '';
	if (typeof cell !== 'string') return amount(cell.cents);
	// A spreadsheet runs text that starts like this as a formula. Names and descriptions
	// are typed by people, or copied from a supplier: an apostrophe keeps them text.
	const text = /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;
	return /[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(rows: readonly (readonly CsvCell[])[]): string {
	return '\ufeff' + rows.map((row) => `${row.map(field).join(';')}\r\n`).join('');
}
