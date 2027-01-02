/**
 * Calendar dates without a time, written as "2027-01-31". Stuiver keeps every date of
 * the bookkeeping this way, so a date never shifts with a time zone.
 */
export type IsoDate = string;

const SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Whether the text is a date that exists, such as "2028-02-29" but not "2027-02-29". */
export function isIsoDate(input: unknown): input is IsoDate {
	if (typeof input !== 'string') return false;
	const match = SHAPE.exec(input);
	if (!match) return false;
	const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
	if (year < 1000) return false;
	const date = new Date(Date.UTC(year, month - 1, day));
	return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function toUtc(date: IsoDate): Date {
	if (!isIsoDate(date)) throw new RangeError(`Not a date: ${date}`);
	return new Date(`${date}T00:00:00Z`);
}

/** Today's date in the Netherlands, also when the server keeps another time. */
export function todayInTheNetherlands(now: Date = new Date()): IsoDate {
	// The Canadian notation happens to be year-month-day.
	return new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Europe/Amsterdam',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(now);
}

export function addDays(date: IsoDate, days: number): IsoDate {
	const result = toUtc(date);
	result.setUTCDate(result.getUTCDate() + days);
	return result.toISOString().slice(0, 10);
}

/** How many days `to` lies after `from`; below zero when it lies before. */
export function daysBetween(from: IsoDate, to: IsoDate): number {
	return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
}

export function yearOf(date: IsoDate): number {
	return toUtc(date).getUTCFullYear();
}

/** A date as people write it: "3 januari 2027" in Dutch. */
export function formatDate(date: IsoDate, locale: string): string {
	return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
		toUtc(date)
	);
}

/** A short date for lists: "3 jan 2027" in Dutch. */
export function formatDateShort(date: IsoDate, locale: string): string {
	return new Intl.DateTimeFormat(locale, {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		timeZone: 'UTC'
	})
		.format(toUtc(date))
		.replace('.', '');
}

/** A moment with its time in the Netherlands: "3 januari 2027 om 14:32" in Dutch. */
export function formatMoment(moment: Date, locale: string): string {
	return new Intl.DateTimeFormat(locale, {
		dateStyle: 'long',
		timeStyle: 'short',
		timeZone: 'Europe/Amsterdam'
	}).format(moment);
}

/** A date as it is typed into a field: "31-01-2027". */
export function formatDateInput(date: IsoDate): string {
	const [year, month, day] = date.split('-');
	return `${day}-${month}-${year}`;
}

/**
 * The year that is meant by a day and month typed without one, given as "12-28". It is the
 * year of today, or the year before when the date would otherwise lie after `latest`, the
 * last day that makes sense for the field: in January "28-12" is a day of last month.
 */
export function yearMeant(monthAndDay: string, today: IsoDate, latest?: IsoDate): string {
	const year = today.slice(0, 4);
	const isTooLate = latest !== undefined && `${year}-${monthAndDay}` > latest;
	return isTooLate ? String(Number(year) - 1) : year;
}

/**
 * The `latest` of a field for what lies behind us, such as a receipt or a payment. A day of
 * the coming month is more likely a slip than a day of last year. It stays in this year,
 * where the field refuses it, or it would be booked in the wrong year without a word.
 */
export const latestWhenPast = (today: IsoDate): IsoDate => addDays(today, 31);

/**
 * Reads a date the way people type it: day, month, year, with dashes, slashes, dots or
 * spaces between them, or only digits, two for the day and two for the month, because the
 * number pad of a phone has nothing else. "27" is 2027, and yearMeant() says which year it
 * is without one. Gives null for what is not a date that exists.
 */
export function parseDateInput(input: string, today: IsoDate, latest?: IsoDate): IsoDate | null {
	const text = input.trim();
	if (isIsoDate(text)) return text;
	const match =
		/^(\d{1,2})[-/. ](\d{1,2})(?:[-/. ](\d{2}|\d{4}))?$/.exec(text) ??
		/^(\d{2})(\d{2})(\d{2}|\d{4})?$/.exec(text);
	if (!match) return null;
	const [, day, month, typedYear] = match;
	const monthAndDay = `${month!.padStart(2, '0')}-${day!.padStart(2, '0')}`;
	const year = typedYear ?? yearMeant(monthAndDay, today, latest);
	const date = `${year.length === 2 ? `20${year}` : year}-${monthAndDay}`;
	return isIsoDate(date) ? date : null;
}
