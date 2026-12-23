import type Database from 'better-sqlite3';
import type { VatPeriod, VatScheme } from '../company.ts';
import type { IsoDate } from '../dates.ts';
import { toPurchase } from '../cost.ts';
import type { Cents } from '../money.ts';
import { vatReturn, type Sale, type VatReturn } from '../tax/vat-return.ts';
import type { SaleVat } from '../tax/vat.ts';
import {
	invoiceVatDate,
	parsePeriod,
	periodDates,
	periodKey,
	periodOf,
	periodsBetween,
	periodState,
	type Period,
	type PeriodState
} from '../vat-period.ts';
import { getCompany } from './company.ts';
import { listCosts } from './costs.ts';

/*
  The VAT return of a period is worked out from the issued invoices and the costs, each
  time it is looked at. Only what was filed is stored, to compare with.
*/

type SaleRow = {
	id: number;
	number: string;
	invoice_date: IsoDate;
	delivery_date: IsoDate;
	credit_for_id: number | null;
	client: string;
};

export type SaleDocument = {
	id: number;
	number: string;
	date: IsoDate;
	name: string;
	/** Without VAT. */
	base: Cents;
	vat: Cents;
};

export type PurchaseDocument = {
	id: number;
	date: IsoDate;
	name: string;
	total: Cents;
	/** The VAT that counts in this return. */
	vat: Cents;
};

export type PeriodReturn = Period & {
	figures: VatReturn;
	state: PeriodState;
	filed: { on: IsoDate; figures: VatReturn } | null;
	sales: SaleDocument[];
	purchases: PurchaseDocument[];
	/** Invoices dated in the period that were not issued yet, so are not counted. */
	drafts: number;
};

/** Everything the returns are worked out from, read once. */
function read(db: Database.Database) {
	const rows = db
		.prepare(
			`SELECT i.id, i.number, i.invoice_date, i.delivery_date, i.credit_for_id,
				json_extract(i.buyer, '$.name') AS client
			 FROM invoice i WHERE i.status = 'issued' ORDER BY i.invoice_date, i.number_sequence`
		)
		.all() as SaleRow[];
	const vat = db.prepare(
		'SELECT kind AS vat, base, amount AS vatAmount FROM invoice_vat WHERE invoice_id = ?'
	);
	const invoices = rows.map((row) => ({
		row,
		date: invoiceVatDate({
			invoiceDate: row.invoice_date,
			deliveryDate: row.delivery_date,
			isCreditNote: row.credit_for_id !== null
		}),
		sales: vat.all(row.id) as (Sale & { vat: SaleVat })[]
	}));
	const drafts = db
		.prepare("SELECT invoice_date FROM invoice WHERE status = 'draft'")
		.pluck()
		.all() as IsoDate[];
	const returns = db.prepare('SELECT period, filed_on, figures FROM vat_return').all() as {
		period: string;
		filed_on: IsoDate;
		figures: string;
	}[];
	const company = getCompany(db);
	// The choice of period is for whoever files periodically. Otherwise quarters are used.
	const chosen = company.vatScheme === 'standard' ? company.vatPeriod : 'quarter';
	const units = new Map(
		returns.map(({ period }) => {
			const { year, unit } = parsePeriod(period)!;
			return [year, unit] as const;
		})
	);
	return {
		scheme: company.vatScheme,
		/** A year in which something was filed stays divided as it was filed. */
		unitOf: (year: number): VatPeriod => units.get(year) ?? chosen,
		invoices,
		costs: listCosts(db).reverse(),
		drafts,
		filed: new Map(
			returns.map((row) => [
				row.period,
				{ on: row.filed_on, figures: JSON.parse(row.figures) as VatReturn }
			])
		)
	};
}

/**
 * A business that charges VAT files every quarter, also with nothing on it. Under the
 * small-business scheme or with exempt work only a period with VAT to report counts.
 */
const isNeeded = (scheme: VatScheme, figures: VatReturn) =>
	scheme === 'standard' || figures['5a'].vat !== 0 || figures['5b'].vat !== 0;

function compose(data: ReturnType<typeof read>, period: Period, today: IsoDate): PeriodReturn {
	const { from, to } = periodDates(period);
	const within = (date: IsoDate) => date >= from && date <= to;
	const invoices = data.invoices.filter((invoice) => within(invoice.date));
	const costs = data.costs.filter((cost) => within(cost.date));
	const figures = vatReturn(
		invoices.flatMap((invoice) => invoice.sales),
		costs.map(toPurchase)
	);
	const filed = data.filed.get(periodKey(period)) ?? null;
	return {
		...period,
		figures,
		filed,
		state: periodState(period, today, {
			needed: isNeeded(data.scheme, figures),
			figures,
			filed: filed?.figures ?? null
		}),
		sales: invoices.map(({ row, sales }) => ({
			id: row.id,
			number: row.number,
			date: row.invoice_date,
			name: row.client,
			base: sales.reduce((sum, sale) => sum + sale.base, 0),
			vat: sales.reduce((sum, sale) => sum + sale.vatAmount, 0)
		})),
		purchases: costs
			.filter((cost) => cost.vatAmount !== 0)
			.map((cost) => ({
				id: cost.id,
				date: cost.date,
				name: cost.supplier,
				total: cost.total,
				vat: cost.deductibleVat
			})),
		drafts: data.drafts.filter(within).length
	};
}

/** Null when the year of the period is divided in another way. */
export function getReturn(
	db: Database.Database,
	period: Period,
	today: IsoDate
): PeriodReturn | null {
	const data = read(db);
	return data.unitOf(period.year) === period.unit ? compose(data, period, today) : null;
}

/** The periods from the first invoice or cost up to now, the latest first. */
export function listReturns(db: Database.Database, today: IsoDate): PeriodReturn[] {
	const data = read(db);
	const dates = [
		...data.invoices.map((invoice) => invoice.date),
		...data.costs.map((cost) => cost.date),
		today
	].sort();
	return periodsBetween(dates[0]!, today, data.unitOf).map((period) =>
		compose(data, period, today)
	);
}

/**
 * Records that the return of a period was filed, with the figures as they are now. Only
 * for a period that is over. Filing again, after a correction, replaces the record.
 */
export function markFiled(db: Database.Database, period: Period, today: IsoDate): boolean {
	const current = getReturn(db, period, today);
	if (!current || today <= periodDates(period).to) return false;
	db.prepare(
		`INSERT INTO vat_return (period, filed_on, figures) VALUES (?, ?, ?)
		 ON CONFLICT (period) DO UPDATE SET filed_on = excluded.filed_on,
			figures = excluded.figures`
	).run(periodKey(period), today, JSON.stringify(current.figures));
	return true;
}

export function unmarkFiled(db: Database.Database, period: Period): void {
	db.prepare('DELETE FROM vat_return WHERE period = ?').run(periodKey(period));
}

/** Whether the return of the period a date falls in was filed. */
export function isFiled(db: Database.Database, date: IsoDate): boolean {
	const find = db.prepare('SELECT 1 FROM vat_return WHERE period = ?');
	return (['month', 'quarter', 'year'] as const).some(
		(unit) => find.get(periodKey(periodOf(date, unit))) !== undefined
	);
}
