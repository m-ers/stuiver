import { roundHalfUp } from './money.ts';

/**
 * The number of hours, pieces or kilometres on an invoice line, kept in hundredths so
 * that 7,5 hours is exactly 750 and no rounding of fractions can creep in.
 */
export type Hundredths = number;

const MAX_QUANTITY = 99_999_999;

/**
 * Reads a number as people type it: "2", "7,5", "0,25" or "1.5". Thousands are written
 * with points and decimals with a comma, as in Dutch; a point followed by one or two
 * digits is read as a decimal point. At most two decimals, and no spaces inside. Gives
 * null for anything else, such as "0.125", which is neither thousands nor two decimals.
 */
export function parseQuantity(input: string): Hundredths | null {
	const text = input.trim().replace('\u2212', '-');
	const match =
		/^(-?)(\d{1,6}|[1-9]\d{0,2}\.\d{3})(?:,(\d{1,2}))?$/.exec(text) ??
		/^(-?)(\d{1,6})\.(\d{1,2})$/.exec(text);
	if (!match) return null;
	const whole = Number(match[2]!.replaceAll('.', ''));
	const decimals = Number((match[3] ?? '').padEnd(2, '0'));
	const value = whole * 100 + decimals;
	if (value > MAX_QUANTITY) return null;
	return match[1] === '-' && value !== 0 ? -value : value;
}

/** Writes a number without needless zeros: "2", "7,5" or "0,25" in Dutch. */
export function formatQuantity(quantity: Hundredths, locale: string): string {
	return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(
		roundHalfUp(quantity, 1) / 100
	);
}
