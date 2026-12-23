import { roundHalfUp, type Cents } from '../money.ts';
import type { TaxRules } from './rules/types.ts';

/**
 * The VAT on something that is sold.
 * - high, low: the general and the reduced rate (21% and 9% in 2026).
 * - zero: the 0% rate.
 * - reverse-high, reverse-low: the VAT is reversed to the customer ("btw verlegd"), who
 *   reports it at the high or the low rate. Nothing is charged, but the invoice has to
 *   say which rate it is about: "De vergoeding vermeldt u per btw-tarief."
 * - none: no VAT, because the business takes part in the small-business scheme (KOR)
 *   or only makes exempt supplies.
 *
 * Zero, reverse-high and reverse-low are for supplies within the Netherlands: they go to
 * box 1e of the VAT return, which is for the 0% rate "behalve export (vraag 3a) of
 * intracommunautaire leveringen (vraag 3b)". Sales to other countries, with boxes 3a and
 * 3b and the ICP statement (opgaaf ICP), are not supported.
 * Source: Belastingdienst, "Toelichting bij de btw-aangifte (omzetbelasting) 2026" (read
 * 23 December 2026),
 * https://download.belastingdienst.nl/belastingdienst/docs/toelichting_bij_btw_aangifte_ob0731t63fd.pdf
 *
 * Source for reversed VAT: Belastingdienst, "U maakt gebruik van de verleggingsregeling"
 * (read 23 December 2026),
 * https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/zakelijk/btw/administratie_bijhouden/facturen_maken/factuureisen/aangepaste_regels_facturen/u_maakt_gebruik_van_de_verleggingsregeling
 */
export const SALE_VAT_KINDS = [
	'high',
	'low',
	'zero',
	'reverse-high',
	'reverse-low',
	'none'
] as const;
export type SaleVat = (typeof SALE_VAT_KINDS)[number];

export const isSaleVat = (value: unknown): value is SaleVat =>
	(SALE_VAT_KINDS as readonly unknown[]).includes(value);

export const isReversed = (kind: SaleVat): kind is 'reverse-high' | 'reverse-low' =>
	kind === 'reverse-high' || kind === 'reverse-low';

/** The percentage that is charged for a kind of VAT in the given year. */
export function vatPercent(kind: SaleVat, rules: TaxRules): number {
	if (kind === 'high') return rules.vatRates.high;
	if (kind === 'low') return rules.vatRates.low;
	return 0;
}

/**
 * The percentage a kind of VAT is about: what is charged, or with reversed VAT what the
 * customer reports. Null when there is no VAT at all.
 */
export function vatRateOf(kind: SaleVat, rules: TaxRules): number | null {
	if (kind === 'high' || kind === 'reverse-high') return rules.vatRates.high;
	if (kind === 'low' || kind === 'reverse-low') return rules.vatRates.low;
	return kind === 'zero' ? 0 : null;
}

// Checked one by one, because a mistake in the unit (7.5 for 750, 0.21 for 21) can still
// give a product that is a whole number.
function requireWhole(value: number, what: string): void {
	if (!Number.isSafeInteger(value)) throw new RangeError(`${what} must be whole: ${value}`);
}

function requirePercent(percent: number): void {
	if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
		throw new RangeError(`Not a whole percentage from 0 to 100: ${percent}`);
	}
}

/**
 * The amount of an invoice line: the number times the price, in whole cents.
 * The number is given in hundredths, so 7,5 hours is 750.
 */
export function lineAmount(quantityHundredths: number, unitPrice: Cents): Cents {
	requireWhole(quantityHundredths, 'A quantity in hundredths');
	requireWhole(unitPrice, 'A price in cents');
	return roundHalfUp(quantityHundredths * unitPrice, 100);
}

/** The VAT on an amount that does not include it. */
export function vatOnExclusive(amount: Cents, percent: number): Cents {
	requireWhole(amount, 'An amount in cents');
	requirePercent(percent);
	return roundHalfUp(amount * percent, 100);
}

/** The VAT inside an amount that includes it, such as the total of a receipt. */
export function vatFromInclusive(amount: Cents, percent: number): Cents {
	requireWhole(amount, 'An amount in cents');
	requirePercent(percent);
	return roundHalfUp(amount * percent, 100 + percent);
}

export type InvoiceLine = { amount: Cents; vat: SaleVat };

/**
 * The lines of one kind of VAT together. `percent` is what is charged; `rate` is the
 * rate the kind is about, which differs when the VAT is reversed to the customer.
 */
export type VatGroup = {
	kind: SaleVat;
	percent: number;
	rate: number | null;
	base: Cents;
	amount: Cents;
};

export type InvoiceTotals = {
	/** The lines added up, without VAT. */
	subtotal: Cents;
	/** Per kind of VAT on the invoice: the amount it is calculated over and the VAT. */
	vat: VatGroup[];
	vatTotal: Cents;
	total: Cents;
};

/**
 * Adds up an invoice. The VAT is calculated per rate over the total of the lines with
 * that rate and rounded once. The Belastingdienst allows rounding per line or on the
 * total, but not both: "U mag niet beide methodes naast elkaar gebruiken. En u moet in
 * uw keuze voor gebruik van een methode een vaste lijn volgen." Stuiver always rounds
 * on the total.
 * Source: Belastingdienst, "Btw-bedrag afronden" (read 23 December 2026).
 */
export function invoiceTotals(lines: readonly InvoiceLine[], rules: TaxRules): InvoiceTotals {
	for (const line of lines) requireWhole(line.amount, 'An amount in cents');
	const vat = SALE_VAT_KINDS.filter((kind) => lines.some((line) => line.vat === kind)).map(
		(kind) => {
			const base = lines.reduce((sum, line) => (line.vat === kind ? sum + line.amount : sum), 0);
			const percent = vatPercent(kind, rules);
			const rate = vatRateOf(kind, rules);
			return { kind, percent, rate, base, amount: vatOnExclusive(base, percent) };
		}
	);
	const subtotal = vat.reduce((sum, group) => sum + group.base, 0);
	const vatTotal = vat.reduce((sum, group) => sum + group.amount, 0);
	return { subtotal, vat, vatTotal, total: subtotal + vatTotal };
}
