/**
 * Money is kept in whole cents. Sums of whole numbers are exact, where sums of decimal
 * fractions such as 0.1 + 0.2 are not.
 */
export type Cents = number;

/**
 * Divides one whole number by another and rounds to the nearest whole number. A half is
 * rounded away from zero: up for positive amounts, and mirrored for negative ones, so
 * that a credit note for a whole invoice is its exact opposite, to the cent.
 *
 * This is the "rekenkundige methode" the Belastingdienst prescribes for VAT amounts:
 * "Is het 3e cijfer achter de komma lager dan 5, dan rondt u het bedrag naar beneden af.
 * Is het 3e cijfer achter de komma 5 of hoger, dan rondt u het bedrag naar boven af."
 * Source: Belastingdienst, "Btw-bedrag afronden" (read 23 December 2026),
 * https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/zakelijk/btw/administratie_bijhouden/facturen_maken/btw-bedrag_afronden
 */
export function roundHalfUp(numerator: number, denominator: number): number {
	if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator)) {
		throw new RangeError('Amounts are whole numbers');
	}
	if (denominator === 0) throw new RangeError('Cannot divide by zero');
	const negative = numerator < 0 !== denominator < 0;
	const n = Math.abs(numerator);
	const d = Math.abs(denominator);
	const rest = n % d;
	const whole = (n - rest) / d + (rest * 2 >= d ? 1 : 0);
	return negative && whole !== 0 ? -whole : whole;
}

// Up to € 999.999.999,99: far more than a small business needs, and well inside the
// range in which whole numbers are exact.
const DUTCH_NUMBER = /^(\d{1,9}|[1-9]\d{0,2}(?:\.\d{3}){1,2})(?:,(\d{1,2}))?$/;
const POINT_NUMBER = /^(\d{1,9})\.(\d{1,2})$/;
// A minus sign before or after the euro sign, then whatever is left: the number.
const SIGNS = /^([-\u2212]?)[ \u00a0]*€?[ \u00a0]*([-\u2212]?)[ \u00a0]*([^]*)$/;

/**
 * Reads an amount someone typed, such as "12,50", "€ 1.234,56" or "12.50", and gives it
 * in cents. Gives null for anything that is not an amount.
 * A comma always stands before the cents. A point does so only when one or two digits
 * follow it; before three digits it groups thousands, as in "1.234". So "12.345" is
 * over twelve thousand, and "0.125" is no amount at all. The number holds no spaces.
 */
export function parseMoney(input: string): Cents | null {
	const [, before = '', after = '', number = ''] = SIGNS.exec(input.trim()) ?? [];
	const match = DUTCH_NUMBER.exec(number) ?? POINT_NUMBER.exec(number);
	if (!match || (before && after)) return null;
	const [, euros = '', cents = ''] = match;
	const amount = Number(euros.replaceAll('.', '')) * 100 + Number(cents.padEnd(2, '0'));
	return (before || after) && amount !== 0 ? -amount : amount;
}

/** An amount as it was typed, with a minus put in front of it, or taken away again. */
export function turnSign(typed: string): string {
	const text = typed.trim();
	return /^[-\u2212]/.test(text) ? text.slice(1).trimStart() : `-${text}`;
}

/** Writes an amount as it is typed into a field: "1234,50" in Dutch. */
export function formatAmountInput(cents: Cents, locale: string): string {
	return new Intl.NumberFormat(locale, {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
		useGrouping: false
	}).format(cents / 100);
}

/** Writes an amount in euros the way the given language does: "€ 1.234,56" in Dutch. */
export function formatMoney(cents: Cents, locale: string): string {
	if (!Number.isSafeInteger(cents)) throw new RangeError('Amounts are whole cents');
	return new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(
		// Adding zero turns "minus zero" into a plain zero, which is written without a minus.
		cents / 100 + 0
	);
}
