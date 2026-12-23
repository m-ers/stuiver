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
