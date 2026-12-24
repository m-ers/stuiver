import type { VatScheme } from './company.ts';
import type { IsoDate } from './dates.ts';

/*
  A business can change how it stands towards VAT. A document follows the scheme of its own
  date: an invoice that of the day of supply (the VAT and the small-business exemption
  belong to the goods or services supplied while they apply), a cost that of the date on
  the receipt.
*/

/** The scheme that applies from `since` until the next change. */
export type SchemeChange = { since: IsoDate; scheme: VatScheme };

/** The date of the first scheme of a business: it counts for everything before, too. */
export const ALWAYS: IsoDate = '0000-01-01';

/** The scheme on a day. `history` runs from the oldest to the newest change. */
export const schemeOn = (history: readonly SchemeChange[], date: IsoDate): VatScheme =>
	(history.findLast((change) => change.since <= date) ?? history[0])?.scheme ?? 'standard';

/** Whether VAT was charged on at least one day from `from` up to and including `to`. */
export const standardWithin = (
	history: readonly SchemeChange[],
	from: IsoDate,
	to: IsoDate
): boolean =>
	schemeOn(history, from) === 'standard' ||
	history.some((one) => one.since > from && one.since <= to && one.scheme === 'standard');

/**
 * The scheme under which a cost with this date is entered or changed. A saved cost keeps
 * the treatment it was saved with (`saved`), until its date moves to another scheme.
 */
export function costScheme(
	history: readonly SchemeChange[],
	date: IsoDate,
	saved?: { date: IsoDate; scheme: VatScheme }
): VatScheme {
	const scheme = schemeOn(history, date);
	return saved && schemeOn(history, saved.date) === scheme ? saved.scheme : scheme;
}

/**
 * What "Geldt vanaf" starts with: the first day of a quarter that lies nearest to today.
 * A scheme mostly changes on such a day, and is filled in shortly before or after it.
 */
export function nearestQuarterStart(today: IsoDate): IsoDate {
	const year = Number(today.slice(0, 4));
	const month = Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3;
	const [before, after] = [month, month + 3].map((m) => Date.UTC(year, m, 1)) as [number, number];
	const now = Date.parse(today);
	return new Date(now - before < after - now ? before : after).toISOString().slice(0, 10);
}
