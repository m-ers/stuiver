import { formatDateInput } from '../dates.ts';
import type { Texts } from '../i18n/index.ts';
import type { Cents } from '../money.ts';
import { accountName } from './accounts.ts';
import type { Booking } from './bookings.ts';

/* The journal: the list of bookings, on screen and as a file for a spreadsheet. */

export const JOURNAL_SORT_KEYS = ['date', 'party', 'amount'] as const;
export type JournalSortKey = (typeof JOURNAL_SORT_KEYS)[number];
export type JournalSort = { key: JournalSortKey | null; direction: 'asc' | 'desc' };

export function readJournalSort(params: URLSearchParams): JournalSort {
	const asked = params.get('sort');
	const key = JOURNAL_SORT_KEYS.find((one) => one === asked) ?? null;
	return { key, direction: key && params.get('dir') === 'asc' ? 'asc' : 'desc' };
}

/** What a click on the head of a column asks for: that column, or the other way round. */
export function journalSortChange(sort: JournalSort, key: JournalSortKey): JournalSort {
	if (sort.key === key) return { key, direction: sort.direction === 'asc' ? 'desc' : 'asc' };
	// Names are looked up from A; dates and amounts from the latest and the largest.
	return { key, direction: key === 'party' ? 'asc' : 'desc' };
}

export const journalQuery = ({ key, direction }: JournalSort) =>
	key ? `?sort=${key}&dir=${direction}` : '';

/** What a booking is about: the sum of one of its two sides. */
export const bookingAmount = (booking: Booking): Cents =>
	booking.lines.reduce((sum, line) => sum + Math.max(0, line.amount), 0);

/** Sorts bookings that are given oldest first. Without a choice the newest stand first. */
export function sortJournal(bookings: readonly Booking[], sort: JournalSort): Booking[] {
	const newest = [...bookings].reverse();
	if (!sort.key) return newest;
	const compare: Record<JournalSortKey, (a: Booking, b: Booking) => number> = {
		date: (a, b) => a.date.localeCompare(b.date),
		party: (a, b) => a.party.localeCompare(b.party, 'nl'),
		amount: (a, b) => bookingAmount(a) - bookingAmount(b)
	};
	const sign = sort.direction === 'asc' ? 1 : -1;
	// The sort is stable: among equals the newest stays first.
	return newest.sort((a, b) => sign * compare[sort.key!](a, b));
}

/**
 * A field of the file. Text that a spreadsheet would run as a formula, such as a supplier
 * called "=1+1", gets a quote in front, which makes it plain text again.
 */
function field(text: string): string {
	const plain = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
	return /[;"\r\n]/.test(plain) ? `"${plain.replaceAll('"', '""')}"` : plain;
}

/** "1234,56", or nothing for nothing: the way a Dutch spreadsheet reads a number. */
const number = (cents: Cents) => (cents === 0 ? '' : (cents / 100).toFixed(2).replace('.', ','));

/**
 * The journal as CSV, one row per line of a booking, in the order the bookings are given.
 * Semicolons, a comma before the cents and a byte order mark: what Excel expects in Dutch.
 */
export function journalCsv(bookings: readonly Booking[], t: Texts): string {
	const c = t.journal.csv;
	const rows = [
		[c.booking, c.date, c.type, c.reference, c.party, c.account, c.debit, c.credit],
		...bookings.flatMap((booking, i) =>
			booking.lines.map((line) => [
				String(i + 1),
				formatDateInput(booking.date),
				t.journal.types[booking.source.type],
				field(booking.reference),
				field(booking.party),
				field(accountName(line.account, t)),
				number(Math.max(0, line.amount)),
				number(Math.max(0, -line.amount))
			])
		)
	];
	return '\ufeff' + rows.map((row) => row.join(';') + '\r\n').join('');
}
