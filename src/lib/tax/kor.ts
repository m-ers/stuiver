import type { Cents } from '../money.ts';
import type { TaxRules } from './rules/types.ts';

/**
 * The small-business scheme (kleineondernemersregeling, KOR): no VAT on invoices as
 * long as the turnover of the calendar year stays within the limit.
 *
 * "Zodra uw omzet boven de € 20.000 in 1 kalenderjaar komt, mag u namelijk geen gebruik
 * meer maken van de KOR. U moet zich op dat moment direct afmelden. Ook de
 * omzetoverschrijdende handeling zelf valt niet meer onder de btw-vrijstelling. U moet
 * daarom over het volledige bedrag van die levering of dienst btw aan uw klant in
 * rekening brengen."
 * Source: Belastingdienst, "Afmelden voor de kleineondernemersregeling (KOR)" (read
 * 23 December 2026), https://www.belastingdienst.nl/wps/wcm/connect/nl/btw/content/afmelden-kor
 *
 * Passing the limit ends the scheme at that moment, and it does not come back that year:
 * after leaving you cannot take part for "de rest van het kalenderjaar waarin u bent
 * afgemeld, en het jaar erop" (same page). A credit note afterwards changes nothing.
 *
 * The turnover is what you charge customers in the calendar year, without VAT. In the
 * scheme you charge no VAT, so: "Uw omzet is dan het totaal van alle bedragen die u aan uw
 * klant berekent." Not all of it counts for the limit. Left out are, for example,
 * "investeringsgoederen die in uw onderneming zijn gebruikt", sales taxed in another
 * country and some exempt sales.
 * Stuiver counts every invoice, so its figure can be too high. It is never too low, as
 * long as every sale is on an invoice in Stuiver.
 * Source: Belastingdienst, "Voorwaarden voor deelname aan de kleineondernemersregeling
 * (KOR)" (read 23 December 2026),
 * https://www.belastingdienst.nl/wps/wcm/connect/nl/btw/content/kor-voorwaarden
 */

/**
 * Whether a new sale takes the turnover of the year over the limit. Such a sale is
 * taxed in full, and the scheme ends with it. A credit note or a sale of nothing never
 * takes the turnover over the limit, also when it already was over it.
 */
export function korSaleExceedsLimit(turnoverSoFar: Cents, sale: Cents, rules: TaxRules): boolean {
	return sale > 0 && turnoverSoFar + sale > rules.korTurnoverLimit;
}

export type KorMeter = {
	turnover: Cents;
	limit: Cents;
	/** What can still be charged this year within the scheme. Never below zero. */
	remaining: Cents;
	exceeded: boolean;
};

/**
 * How the turnover of a calendar year stands against the limit now. This is not the same
 * as whether the scheme still applies: a credit note can bring the turnover back under
 * the limit, but it does not bring the scheme back. Whoever uses the meter has to remember
 * that the limit was passed.
 */
export function korMeter(turnover: Cents, rules: TaxRules): KorMeter {
	const limit = rules.korTurnoverLimit;
	return { turnover, limit, remaining: Math.max(0, limit - turnover), exceeded: turnover > limit };
}
