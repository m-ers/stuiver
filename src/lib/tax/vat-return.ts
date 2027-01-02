import type { Cents } from '../money.ts';
import { isReversed, type SaleVat } from './vat.ts';

/**
 * The VAT return (btw-aangifte) per quarter: which amount goes into which box (rubriek).
 *
 * Sources, both read 23 December 2026:
 * - Belastingdienst, "Toelichting bij de btw-aangifte (omzetbelasting) 2026", version of
 *   October 2026, the part for businesses in the Netherlands,
 *   https://download.belastingdienst.nl/belastingdienst/docs/toelichting_bij_btw_aangifte_ob0731t63fd.pdf
 * - Belastingdienst, "Wanneer moeten mijn btw-aangifte en betaling binnen zijn?",
 *   https://www.belastingdienst.nl/wps/wcm/connect/nl/btw/content/uiterste-aangifte-en-betaaldatums
 *
 * Left out, because Stuiver does not record them: box 1c (other rates), 1d (private
 * use), 3a, 3b and 3c (supplies to other countries). The README says so. Of these only 1d
 * concerns nearly everyone, so the screen names it with the last return of the year: "Vul
 * deze vraag alleen in de laatste aangifte van het jaar in."
 *
 * Stuiver follows the invoice method (factuurstelsel) for sales to businesses:
 * - Sales: "De datum van de factuur bepaalt in welk tijdvak u de btw moet aangeven." An
 *   invoice has to be sent "uiterlijk op de 15e dag na de maand waarin u de goederen of
 *   diensten hebt geleverd". One that is sent later counts in the period in which it
 *   should have been sent at the latest: see `saleVatDate`.
 * - Purchases: the VAT is deducted on the basis of the invoices received in the period,
 *   and "De factuurdatum bepaalt in welk tijdvak u de btw aangeeft." There is nothing to
 *   deduct before the invoice is there. One exception, for whoever collects the purchases
 *   of a period: a service from another EU country belongs to the period in which it was
 *   supplied, "De factuurdatum is hierbij niet van belang."
 *
 * Not handled, because the VAT is then due at another moment:
 * - customers you do not have to invoice, such as most private individuals: the VAT is
 *   due when the work is done or the goods are supplied;
 * - prepayments a customer makes voluntarily: due when the money comes in;
 * - private use of goods and services of the business: in the last return of the year;
 * - continuous supplies under a running contract;
 * - the cash method (kasstelsel): due when the customer pays.
 * Source: Belastingdienst, "Factuurstelsel: btw berekenen op basis van facturen die u
 * verstuurt" (read 23 December 2026),
 * https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/zakelijk/btw/btw_aangifte_doen_en_betalen/bereken_het_bedrag/hoe_berekent_u_het_btw_bedrag/factuurstelsel
 * and, for the services from another EU country, box 4b in the first source.
 */

/**
 * Where the Belastingdienst explains how a filed return is corrected: with the form
 * "Suppletie btw" above € 1.000, "binnen 8 weken nadat u de fout ontdekte". What is still
 * owed then is paid on an assessment (naheffingsaanslag), not before. Read 2 January 2027.
 */
export const CORRECTION_PAGE =
	'https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/zakelijk/btw/btw_aangifte_doen_en_betalen/aangifte_corrigeren/aangifte_corrigeren';

/** A sale in the period: the amount without VAT and the VAT that was charged. */
export type Sale = { vat: SaleVat; base: Cents; vatAmount: Cents };

/**
 * The VAT on something that is bought.
 * - dutch: the supplier charged Dutch VAT.
 * - reverse: a Dutch supplier reversed the VAT to you ("btw verlegd").
 * - eu: bought from a business in another EU country, without VAT on the invoice. Not for
 *   its services on real estate, such as work on a building in the Netherlands: "Dit geldt
 *   niet voor diensten aan onroerende zaken. Die vult u in bij vraag 2a." Record those as
 *   `reverse`.
 * - outside-eu: a service from a business outside the EU, without VAT on the invoice.
 *   Goods imported from outside the EU are not supported.
 * - none: no VAT, or VAT that is not Dutch.
 * In the three cases in the middle you owe the VAT yourself; `vatAmount` is then the
 * Dutch VAT calculated over the amount.
 */
export type PurchaseVat = 'dutch' | 'reverse' | 'eu' | 'outside-eu' | 'none';

/**
 * A purchase in the period. `deductibleVat` is the part of `vatAmount` that may be
 * deducted, from nothing to all of it (both below zero when a supplier takes something
 * back). It is 0 for food and drink in a restaurant, and for any purchase of a business in
 * the small-business scheme (KOR) or with only exempt supplies. It is a part of the VAT
 * for something that is also used privately, when you deduct no VAT "voor het deel dat u
 * privé gebruikt of gaat gebruiken" (the first source, at box 5b), or that is used for
 * both taxed and exempt supplies.
 */
export type Purchase = {
	vat: PurchaseVat;
	base: Cents;
	vatAmount: Cents;
	deductibleVat: Cents;
};

type Both = { base: number; vat: number };

/** The boxes with a turnover column and a VAT column. */
export type BoxSums = {
	/** Supplies taxed at the high rate. */
	'1a': Both;
	/** Supplies taxed at the low rate. */
	'1b': Both;
	/** Supplies taxed at 0% or not taxed with you, such as VAT reversed to the customer. */
	'1e': { base: number };
	/** Supplies within the Netherlands for which the VAT is reversed to you. */
	'2a': Both;
	/** Supplies from countries outside the EU. */
	'4a': Both;
	/** Supplies from countries within the EU. */
	'4b': Both;
	/** Input VAT (voorbelasting): the VAT you may deduct. */
	'5b': { vat: number };
};

export type VatReturn = BoxSums & {
	/** VAT owed: the VAT of boxes 1 to 4 together. */
	'5a': { vat: number };
	/** What to pay, or below zero what comes back. */
	total: number;
};

function requireCents(...amounts: number[]): void {
	for (const amount of amounts) {
		if (!Number.isSafeInteger(amount)) {
			throw new RangeError(`Amounts are whole cents: ${amount}`);
		}
	}
}

/**
 * Adds the sales and purchases of a period up per box, in cents.
 *
 * - A sale goes to 1a or 1b by its rate, and to 1e when it is taxed at 0% or the VAT is
 *   reversed to the customer. Sales without VAT are not reported: "Leveringen van
 *   goederen en diensten die onder een vrijstelling vallen, hoeft u niet aan te geven."
 * - VAT that is reversed to you is owed in 2a, 4a or 4b and deducted again in 5b: "Het
 *   btw-bedrag dat u hebt aangegeven, kunt u onder voorwaarden weer als voorbelasting
 *   aftrekken bij vraag 5b [...] Toch moet u vraag 2a en 5b invullen."
 * - Dutch VAT charged by a supplier goes to 5b.
 * - Of all VAT on purchases only the deductible part goes to 5b.
 *
 * Throws a RangeError on amounts that cannot be right: not in whole cents, VAT on a sale
 * of a kind that charges none, more deductible VAT than there is VAT, or deductible VAT
 * on a purchase without Dutch VAT.
 */
export function sumBoxes(sales: readonly Sale[], purchases: readonly Purchase[]): BoxSums {
	const sums: BoxSums = {
		'1a': { base: 0, vat: 0 },
		'1b': { base: 0, vat: 0 },
		'1e': { base: 0 },
		'2a': { base: 0, vat: 0 },
		'4a': { base: 0, vat: 0 },
		'4b': { base: 0, vat: 0 },
		'5b': { vat: 0 }
	};
	const add = (box: Both, base: Cents, vat: Cents) => {
		box.base += base;
		box.vat += vat;
	};

	for (const sale of sales) {
		requireCents(sale.base, sale.vatAmount);
		if (sale.vat !== 'high' && sale.vat !== 'low' && sale.vatAmount !== 0) {
			throw new RangeError(`A sale of the kind "${sale.vat}" charges no VAT: ${sale.vatAmount}`);
		}
		if (sale.vat === 'high') add(sums['1a'], sale.base, sale.vatAmount);
		else if (sale.vat === 'low') add(sums['1b'], sale.base, sale.vatAmount);
		else if (sale.vat === 'zero' || isReversed(sale.vat)) sums['1e'].base += sale.base;
	}

	const owedBox = { reverse: '2a', 'outside-eu': '4a', eu: '4b' } as const;
	for (const purchase of purchases) {
		const { vatAmount, deductibleVat } = purchase;
		requireCents(purchase.base, vatAmount, deductibleVat);
		if (deductibleVat < Math.min(0, vatAmount) || deductibleVat > Math.max(0, vatAmount)) {
			throw new RangeError(`Deductible VAT ${deductibleVat} is not a part of ${vatAmount}`);
		}
		if (purchase.vat === 'none') {
			// Foreign VAT, for example: there is nothing to deduct in the Dutch return.
			if (deductibleVat !== 0) {
				throw new RangeError(
					`A purchase without Dutch VAT has nothing to deduct: ${deductibleVat}`
				);
			}
			continue;
		}
		if (purchase.vat !== 'dutch') {
			add(sums[owedBox[purchase.vat]], purchase.base, vatAmount);
		}
		sums['5b'].vat += deductibleVat;
	}
	return sums;
}

// Adding zero turns a "minus zero" from the rounding into a plain zero.
const down = (cents: Cents) => Math.floor(cents / 100) + 0;
const up = (cents: Cents) => Math.ceil(cents / 100) + 0;

/**
 * Turns the sums into the whole euros that go on the return: "Rond alle bedragen af op
 * hele euro's. Dit mag u in uw voordeel doen. Zet bij negatieve bedragen een minteken (-)
 * voor het bedrag." So every amount may be rounded in your favour: what you owe, and the
 * turnover next to it, is rounded down, and the VAT you deduct is rounded up. Box 5a is the
 * sum of the VAT amounts as they are filled in.
 *
 * This is on purpose also done for VAT that is reversed to you. The same amount is then
 * rounded down where you owe it and up where you deduct it, which can leave a difference
 * of one euro although the two cancel out to the cent.
 */
export function roundForReturn(sums: BoxSums): VatReturn {
	const both = (box: Both): Both => ({ base: down(box.base), vat: down(box.vat) });
	const rounded = {
		'1a': both(sums['1a']),
		'1b': both(sums['1b']),
		'1e': { base: down(sums['1e'].base) },
		'2a': both(sums['2a']),
		'4a': both(sums['4a']),
		'4b': both(sums['4b']),
		'5b': { vat: up(sums['5b'].vat) }
	};
	const owed =
		rounded['1a'].vat +
		rounded['1b'].vat +
		rounded['2a'].vat +
		rounded['4a'].vat +
		rounded['4b'].vat;
	return { ...rounded, '5a': { vat: owed }, total: owed - rounded['5b'].vat };
}

/** The VAT return of a period, in whole euros. */
export function vatReturn(sales: readonly Sale[], purchases: readonly Purchase[]): VatReturn {
	return roundForReturn(sumBoxes(sales, purchases));
}

export type Quarter = 1 | 2 | 3 | 4;

const pad = (value: number, length = 2) => String(value).padStart(length, '0');
const lastDay = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

function parseDate(date: string): { year: number; month: number } {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
	const [year, month, day] = match ? match.slice(1).map(Number) : [];
	if (!year || !month || !day || month > 12 || day > lastDay(year, month)) {
		throw new RangeError(`Not a date: "${date}"`);
	}
	return { year, month };
}

/** The quarter a date (YYYY-MM-DD) falls in. */
export function quarterOf(date: string): { year: number; quarter: Quarter } {
	const { year, month } = parseDate(date);
	return { year, quarter: Math.ceil(month / 3) as Quarter };
}

/**
 * The date that decides in which period the VAT on a sale to a business is reported: the
 * invoice date, unless the invoice was sent too late. "Als u een factuur later hebt
 * verstuurd, moet u de btw aangeven in het tijdvak waarin u de factuur uiterlijk had
 * moeten versturen." That is the 15th of the month after the month of delivery.
 * Source: the page about the factuurstelsel named at the top of this file.
 */
export function saleVatDate(invoiceDate: string, deliveryDate: string): string {
	parseDate(invoiceDate);
	const { year, month } = parseDate(deliveryDate);
	const latest =
		month === 12 ? `${pad(year + 1, 4)}-01-15` : `${pad(year, 4)}-${pad(month + 1)}-15`;
	// Dates written as YYYY-MM-DD sort in the order of the calendar.
	return invoiceDate > latest ? latest : invoiceDate;
}

/** The first and the last day of a quarter. */
export function quarterDates(year: number, quarter: Quarter): { from: string; to: string } {
	const lastMonth = quarter * 3;
	return {
		from: `${year}-${pad(lastMonth - 2)}-01`,
		to: `${year}-${pad(lastMonth)}-${lastDay(year, lastMonth)}`
	};
}

/**
 * The last day on which the return and the payment of a quarter have to be in: the last
 * day of the month after the quarter, also when that is a Saturday or a Sunday.
 */
export function vatReturnDueDate(year: number, quarter: Quarter): string {
	const dueYear = quarter === 4 ? year + 1 : year;
	const dueMonth = quarter === 4 ? 1 : quarter * 3 + 1;
	return `${dueYear}-${pad(dueMonth)}-${lastDay(dueYear, dueMonth)}`;
}
