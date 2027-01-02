import type Database from 'better-sqlite3';
import { vatOf } from '../cost.ts';
import type { IsoDate } from '../dates.ts';
import { schemeOn, type SchemeChange } from '../vat-scheme.ts';
import { vatSchemes } from './company.ts';
import { listCosts, setVat } from './costs.ts';
import { isFiled } from './vat-returns.ts';

/*
  A change of VAT scheme is often filled in after the day it starts on. What was entered in
  between still follows the scheme before it: a saved document never changes by itself. Under
  the small-business scheme that is wrong: "U trekt de btw over uw zakelijke kosten en
  investeringen niet af."
  Source: Belastingdienst, "Wat betekent meedoen met de kleineondernemersregeling (KOR)?"
  (read 2 January 2027),
  https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/zakelijk/btw/hoe_werkt_de_btw/kleineondernemersregeling/wat-betekent-meedoen-met-de-kleineondernemersregeling/
*/

/** The first day of the last change of scheme that is recorded. */
const lastChange = (history: readonly SchemeChange[]): IsoDate | undefined =>
	history.length > 1 ? history.at(-1)!.since : undefined;

/**
 * The costs from `since` on that do not follow the scheme of their date, with the VAT they
 * should have. Not those of a period whose return was filed.
 */
function costsLeftBehind(
	db: Database.Database,
	history: readonly SchemeChange[],
	since: IsoDate | undefined
) {
	if (since === undefined) return [];
	return listCosts(db).flatMap((cost) => {
		if (cost.date < since || isFiled(db, cost.date)) return [];
		const vat = vatOf({ ...cost, typedVat: cost.vatAmount }, schemeOn(history, cost.date));
		const same = vat.vat === cost.vat && vat.deductibleVat === cost.deductibleVat;
		return same && vat.vatAmount === cost.vatAmount ? [] : [{ id: cost.id, ...vat }];
	});
}

export type LeftBehind = {
	/** The first day of the change. */
	since: IsoDate;
	/** How many costs can still be changed. */
	costs: number;
	/** The numbers of the invoices that were issued under the scheme before it. These stay. */
	invoices: string[];
	/**
	 * How many costs say nothing of VAT, now that it can be deducted again. Under the scheme
	 * before it was not asked for, so only the receipt tells whether there was any.
	 */
	withoutVat: number;
};

/**
 * What still follows the scheme from before the last change, or null when nothing does.
 * `from` is the day a change was just filled in with. A change that is taken back leaves no
 * trace in the history, while what was entered in between is still there.
 */
export function leftBehind(db: Database.Database, from?: IsoDate): LeftBehind | null {
	const history = vatSchemes(db);
	const since = from ?? lastChange(history);
	if (since === undefined) return null;
	const issued = db
		.prepare(
			`SELECT number, delivery_date AS date, json_extract(seller, '$.vatScheme') AS scheme
			 FROM invoice
			 WHERE status = 'issued' AND credit_for_id IS NULL AND delivery_date >= ?
			 ORDER BY invoice_date, number_sequence`
		)
		.all(since) as { number: string; date: IsoDate; scheme: string }[];
	const invoices = issued
		.filter((invoice) => invoice.scheme !== schemeOn(history, invoice.date))
		.map((invoice) => invoice.number);
	const costs = costsLeftBehind(db, history, since).length;
	const withoutVat = listCosts(db).filter(
		(cost) =>
			cost.date >= since &&
			cost.vat === 'none' &&
			schemeOn(history, cost.date) === 'standard' &&
			!isFiled(db, cost.date)
	).length;
	return costs > 0 || invoices.length > 0 || withoutVat > 0
		? { since, costs, invoices, withoutVat }
		: null;
}

/** Gives the costs that were left behind the VAT of the scheme of their date. */
export function bringCostsAlong(db: Database.Database, from?: IsoDate): void {
	db.transaction(() => {
		const history = vatSchemes(db);
		setVat(db, costsLeftBehind(db, history, from ?? lastChange(history)));
	}).immediate();
}
