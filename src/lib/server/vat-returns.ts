import type Database from 'better-sqlite3';
import type { VatPeriod } from '../company.ts';
import { isIsoDate, type IsoDate } from '../dates.ts';
import { toPurchase } from '../cost.ts';
import { supplyDates } from '../invoice.ts';
import { vatParts } from '../ledger/turnover.ts';
import type { Cents } from '../money.ts';
import { hasRules, rulesFor } from '../tax/rules/index.ts';
import { vatReturn, type Sale, type VatReturn } from '../tax/vat-return.ts';
import type { SaleVat } from '../tax/vat.ts';
import {
	combine,
	invoiceVatDate,
	isEmpty,
	parsePeriod,
	periodDates,
	periodKey,
	periodOf,
	periodsBetween,
	periodState,
	sameFigures,
	unitIn,
	type Period,
	type PeriodState
} from '../vat-period.ts';
import { standardWithin, type SchemeChange } from '../vat-scheme.ts';
import { vatPeriods, vatSchemes } from './company.ts';
import { listDrafts } from './cost-drafts.ts';
import { listCosts } from './costs.ts';
import { getInvoice } from './invoices.ts';
import { ledgerInvoices } from './ledger.ts';

/*
  The VAT return of a period is worked out from the issued invoices and the costs, each
  time it is looked at. Only what was filed is stored, to compare with.
*/

type SaleRow = {
	id: number;
	number: string;
	invoice_date: IsoDate;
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

/**
 * What a filed return came to, in whole euros: to be paid, or below zero to come back. A
 * separate correction is no part of it: the Belastingdienst sends an assessment for that.
 */
export type ReturnPayment = {
	amount: number;
	/** 'unknown' for a return from before this was kept. Nothing is asked for it. */
	state: 'open' | 'paid' | 'unknown';
	on: IsoDate | null;
	/** The movement on the bank that says so. */
	bankLineId: number | null;
};

/** A difference in an earlier, filed period that goes into another return. */
export type Correction = { period: Period; total: number };

export type PeriodReturn = Period & {
	/** What goes, or went, on the return: corrections of earlier periods included. */
	figures: VatReturn;
	state: PeriodState;
	filed: {
		on: IsoDate;
		figures: VatReturn;
		/** When a correction of this period was last filed separately. */
		correctedOn: IsoDate | null;
		/** How many separate corrections were recorded. */
		separate: number;
		/** A later return put something of this period right, so it stays filed. */
		locked: boolean;
		/** Null when the return came to nothing and nothing was recorded for it. */
		payment: ReturnPayment | null;
	} | null;
	/** The corrections of earlier periods that are part of `figures`. */
	corrections: Correction[];
	/** The same, box by box, per period. */
	parts: Record<string, VatReturn>;
	/**
	 * For a filed period that was changed since and not put right yet: the difference, and
	 * the return it goes into. `carriedTo` is null when it has to be corrected separately.
	 */
	outstanding: { total: number; carriedTo: Period | null; difference: VatReturn } | null;
	/**
	 * What a filed period should say by now, when that is not what was filed and it is not
	 * left to a later return. These are the amounts for a separate correction.
	 */
	corrected: VatReturn | null;
	sales: SaleDocument[];
	purchases: PurchaseDocument[];
	/** Invoices dated in the period that were not issued yet, so are not counted. */
	drafts: number;
	/** Costs dated in the period that were not finished, so are not counted either. */
	costDrafts: number;
	/** Movements on the bank in the period that nothing was said about yet. */
	bankLines: number;
};

type Supplement = { on: IsoDate; difference: VatReturn };

const total = (figures: VatReturn, parts: VatReturn[]) =>
	parts.reduce((sum, part) => combine(sum, part), figures);

/** What had to be paid with a return: its own figures, and the corrections that went along. */
const cameTo = (figures: VatReturn, included: Record<string, VatReturn>) =>
	total(figures, Object.values(included)).total;

/** Everything the returns are worked out from, read once. */
function read(db: Database.Database) {
	const rows = db
		.prepare(
			`SELECT i.id, i.number, i.invoice_date, i.credit_for_id,
				json_extract(i.buyer, '$.name') AS client
			 FROM invoice i WHERE i.status = 'issued' ORDER BY i.invoice_date, i.number_sequence`
		)
		.all() as SaleRow[];
	const booked = new Map(ledgerInvoices(db).map((invoice) => [invoice.id, invoice]));
	// Each line counts by its own day of supply, so an invoice can be in several periods.
	const invoices = rows.flatMap((row) => {
		const parts = vatParts(booked.get(row.id)!, (deliveryDate) =>
			invoiceVatDate({
				invoiceDate: row.invoice_date,
				deliveryDate,
				isCreditNote: row.credit_for_id !== null
			})
		);
		const dates = [...new Set(parts.map((part) => part.date))].sort();
		return dates.map((date) => ({
			row,
			date,
			sales: parts
				.filter((part) => part.date === date)
				.map(({ kind, base, amount }) => ({ vat: kind, base, vatAmount: amount }))
		}));
	});
	// A draft counts, once issued, in the period of the same date as any other invoice.
	const drafts = (
		db.prepare(`SELECT id FROM invoice WHERE status = 'draft'`).pluck().all() as number[]
	).map((id) => {
		const { invoiceDate, deliveryDate, lines, creditFor } = getInvoice(db, id)!;
		const isCreditNote = creditFor !== null;
		return supplyDates(lines, deliveryDate).map((supplied) =>
			invoiceVatDate({ invoiceDate, deliveryDate: supplied, isCreditNote })
		);
	});
	const costDrafts = listDrafts(db)
		.map((draft) => draft.values.date)
		.filter(isIsoDate);
	const bankLines = db
		.prepare('SELECT booked_on FROM bank_line WHERE kind IS NULL')
		.pluck()
		.all() as IsoDate[];
	const returns = db
		.prepare(
			`SELECT r.period, r.filed_on, r.figures, r.included, r.supplements,
				COALESCE(l.booked_on, r.paid_on) AS paid_on, l.id AS line_id
			 FROM vat_return r LEFT JOIN bank_line l ON l.vat_period = r.period`
		)
		.all() as {
		period: string;
		filed_on: IsoDate;
		figures: string;
		included: string;
		supplements: string;
		paid_on: IsoDate | '' | null;
		line_id: number | null;
	}[];
	const choices = vatPeriods(db);
	const schemes = vatSchemes(db);
	// The choice of period is for whoever files periodically in that year. Otherwise
	// quarters are used.
	const chosen = (year: number) =>
		standardWithin(schemes, `${year}-01-01`, `${year}-12-31`) ? unitIn(choices, year) : 'quarter';
	const units = new Map(
		returns.map(({ period }) => {
			const { year, unit } = parsePeriod(period)!;
			return [year, unit] as const;
		})
	);
	return {
		schemes,
		/** A year in which something was filed stays divided as it was filed. */
		unitOf: (year: number): VatPeriod => units.get(year) ?? chosen(year),
		invoices,
		costs: listCosts(db).reverse(),
		drafts,
		costDrafts,
		bankLines,
		records: new Map(
			returns.map((row) => {
				const figures = JSON.parse(row.figures) as VatReturn;
				const included = JSON.parse(row.included) as Record<string, VatReturn>;
				const amount = cameTo(figures, included);
				const payment: ReturnPayment = {
					amount,
					state: row.paid_on === null ? 'open' : row.paid_on === '' ? 'unknown' : 'paid',
					on: row.paid_on || null,
					bankLineId: row.line_id
				};
				return [
					row.period,
					{
						on: row.filed_on,
						figures,
						included,
						supplements: JSON.parse(row.supplements) as Supplement[],
						payment: amount === 0 && !row.paid_on ? null : payment
					}
				];
			})
		)
	};
}

/** Whether VAT was charged in the period, so that a return is filed also with nothing on it. */
function chargesVat(schemes: readonly SchemeChange[], period: Period): boolean {
	const { from, to } = periodDates(period);
	return standardWithin(schemes, from, to);
}

/**
 * A period in which the business charged VAT, if only for a day, has a return. One that was
 * wholly under the small-business scheme or exempt only with VAT to report.
 */
const isNeeded = (schemes: readonly SchemeChange[], period: Period, figures: VatReturn) =>
	chargesVat(schemes, period) || figures['5a'].vat !== 0 || figures['5b'].vat !== 0;

/** A period with what its own invoices and costs come to. */
function own(data: ReturnType<typeof read>, period: Period) {
	const { from, to } = periodDates(period);
	const within = (date: IsoDate) => date >= from && date <= to;
	// Once per invoice, with what of it falls in this period.
	const invoices = [
		...Map.groupBy(
			data.invoices.filter((invoice) => within(invoice.date)),
			(invoice) => invoice.row
		)
	].map(([row, parts]) => ({
		row,
		date: parts[0]!.date,
		sales: parts.flatMap((one) => one.sales)
	}));
	const costs = data.costs.filter((cost) => within(cost.date));
	return {
		period,
		invoices,
		costs,
		drafts: data.drafts.filter((dates) => dates.some(within)).length,
		costDrafts: data.costDrafts.filter(within).length,
		bankLines: data.bankLines.filter(within).length,
		figures: vatReturn(
			invoices.flatMap((invoice) => invoice.sales),
			costs.map(toPurchase)
		)
	};
}

/**
 * All periods from the first invoice, cost or filed return up to now, the latest first,
 * with the corrections put where they belong. `also` is a period to have in any case.
 */
function build(data: ReturnType<typeof read>, today: IsoDate, also?: Period): PeriodReturn[] {
	const dates = [
		...data.invoices.map((invoice) => invoice.date),
		...data.costs.map((cost) => cost.date),
		...[...data.records.keys()].map((key) => periodDates(parsePeriod(key)!).from),
		today
	].sort();
	const periods = periodsBetween(dates[0]!, today, data.unitOf);
	if (also && !periods.some((one) => periodKey(one) === periodKey(also))) periods.push(also);
	// The oldest first: a correction goes into a later return.
	periods.sort((a, b) => periodDates(a).from.localeCompare(periodDates(b).from));
	const all = periods.map((period) => own(data, period));

	const carried = new Map<string, Record<string, VatReturn>>();
	const outstanding = new Map<string, NonNullable<PeriodReturn['outstanding']>>();
	const locked = new Set<string>();
	const corrected = new Map<string, VatReturn>();
	// A correction can only go on a return after the last one that was filed.
	const lastFiled = all.findLastIndex((one) => data.records.has(periodKey(one.period)));
	for (const [index, one] of all.entries()) {
		const key = periodKey(one.period);
		const record = data.records.get(key);
		if (!record) continue;
		const later = [...data.records.values()].flatMap((other) => other.included[key] ?? []);
		if (later.length > 0) locked.add(key);
		// What this period should say by now: without what went into later returns.
		const now = later.reduce(
			(sum, part) => combine(sum, part, -1),
			total(one.figures, Object.values(record.included))
		);
		const declared = total(
			total(record.figures, Object.values(record.included)),
			record.supplements.map((supplement) => supplement.difference)
		);
		const difference = combine(now, declared, -1);
		if (isEmpty(difference)) continue;
		const carriedBefore = later.reduce((sum, part) => sum + part.total, 0);
		const { year } = one.period;
		// The limit is taken over all that goes into one return, and over all that was
		// carried for one period. Above it a separate correction is always allowed.
		const fits = (next: (typeof all)[number]) => {
			if (!hasRules(year)) return false;
			const others = Object.values(carried.get(periodKey(next.period)) ?? {});
			const together = others.reduce((sum, part) => sum + part.total, difference.total);
			const limit = rulesFor(year).vatCorrectionLimit;
			return [together, carriedBefore + difference.total].every(
				(total) => Math.abs(total) * 100 <= limit
			);
		};
		// Only who files every period has a next return for certain.
		const candidate = all.find(
			(other, i) => i > Math.max(index, lastFiled) && chargesVat(data.schemes, other.period)
		);
		const next = candidate && fits(candidate) ? candidate : undefined;
		if (!next) corrected.set(key, now);
		if (next) {
			const target = periodKey(next.period);
			carried.set(target, { ...carried.get(target), [key]: difference });
		}
		outstanding.set(key, {
			total: difference.total,
			carriedTo: next?.period ?? null,
			difference
		});
	}

	return all.reverse().map(({ period, invoices, costs, figures, ...waiting }) => {
		const key = periodKey(period);
		const record = data.records.get(key) ?? null;
		const parts = record ? record.included : (carried.get(key) ?? {});
		// A filed period says what was declared for it, separate corrections included.
		const onReturn = total(record ? record.figures : figures, [
			...Object.values(parts),
			...(record?.supplements.map((supplement) => supplement.difference) ?? [])
		]);
		const open = outstanding.get(key) ?? null;
		return {
			...period,
			figures: onReturn,
			corrections: Object.entries(parts).map(([from, part]) => ({
				period: parsePeriod(from)!,
				total: part.total
			})),
			parts,
			outstanding: open,
			corrected: corrected.get(key) ?? null,
			filed: record && {
				on: record.on,
				figures: onReturn,
				correctedOn: record.supplements.at(-1)?.on ?? null,
				separate: record.supplements.length,
				locked: locked.has(key),
				payment: record.payment
			},
			state: record
				? open
					? 'changed'
					: 'filed'
				: periodState(period, today, {
						needed: isNeeded(data.schemes, period, onReturn) || Object.keys(parts).length > 0,
						figures: onReturn,
						filed: null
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
			...waiting
		};
	});
}

/** Null when the year of the period is divided in another way. */
export function getReturn(
	db: Database.Database,
	period: Period,
	today: IsoDate
): PeriodReturn | null {
	const data = read(db);
	if (data.unitOf(period.year) !== period.unit) return null;
	return build(data, today, period).find((one) => periodKey(one) === periodKey(period))!;
}

/** The periods from the first invoice or cost up to now, the latest first. */
export const listReturns = (db: Database.Database, today: IsoDate): PeriodReturn[] =>
	build(read(db), today);

/**
 * What became of pressing a button on a period. `seen` is what the screen showed: when the
 * figures are different by now, nothing is recorded.
 */
export type FileResult = 'ok' | 'stale' | 'no';

/**
 * Records that the return of a period was filed, with the figures that are on it. Only for
 * a period that is over, and only once: what changes later is a correction.
 */
export function markFiled(
	db: Database.Database,
	period: Period,
	today: IsoDate,
	seen?: VatReturn
): FileResult {
	return db
		.transaction((): FileResult => {
			const current = getReturn(db, period, today);
			if (!current || current.filed || today <= periodDates(period).to) return 'no';
			if (seen && !sameFigures(seen, current.figures)) return 'stale';
			db.prepare(
				'INSERT INTO vat_return (period, filed_on, figures, included) VALUES (?, ?, ?, ?)'
			).run(
				periodKey(period),
				today,
				JSON.stringify(own(read(db), period).figures),
				JSON.stringify(current.parts)
			);
			return 'ok';
		})
		.immediate();
}

/**
 * Records that what changed in a filed period was on the return already, as with documents
 * entered after a return that was made elsewhere. The figures of the return become those of
 * now, and nothing is left to correct. `seen` is the difference the screen showed.
 */
export function markDeclared(
	db: Database.Database,
	period: Period,
	today: IsoDate,
	seen?: VatReturn
): FileResult {
	return db
		.transaction((): FileResult => {
			const difference = getReturn(db, period, today)?.outstanding?.difference;
			if (!difference) return 'no';
			if (seen && !sameFigures(seen, difference)) return 'stale';
			const { figures } = read(db).records.get(periodKey(period))!;
			db.prepare('UPDATE vat_return SET figures = ? WHERE period = ?').run(
				JSON.stringify(combine(figures, difference)),
				periodKey(period)
			);
			return 'ok';
		})
		.immediate();
}

/**
 * Says on which day a filed return was paid, or came back, and with null that it still has
 * to be. Gives false when it was not filed, or when the bank says it.
 */
export function setReturnPaid(
	db: Database.Database,
	period: Period,
	date: IsoDate | null
): boolean {
	return (
		db
			.prepare(
				`UPDATE vat_return SET paid_on = @date WHERE period = @key
					AND NOT EXISTS (SELECT 1 FROM bank_line WHERE vat_period = @key)`
			)
			.run({ key: periodKey(period), date }).changes === 1
	);
}

/** The filed returns no movement on the bank is tied to, with what they came to. */
export function returnsWithoutBank(
	db: Database.Database
): (Period & Pick<ReturnPayment, 'amount'>)[] {
	const rows = db
		.prepare(
			`SELECT period, figures, included FROM vat_return
			 WHERE period NOT IN (SELECT vat_period FROM bank_line WHERE vat_period IS NOT NULL)`
		)
		.all() as { period: string; figures: string; included: string }[];
	return rows.map(({ period, figures, included }) => ({
		...parsePeriod(period)!,
		amount: cameTo(JSON.parse(figures), JSON.parse(included))
	}));
}

/**
 * Records that the difference of a filed period was corrected separately with the
 * Belastingdienst. `seen` is the corrected return the screen showed.
 */
export function markCorrected(
	db: Database.Database,
	period: Period,
	today: IsoDate,
	seen?: VatReturn
): FileResult {
	return db
		.transaction((): FileResult => {
			const current = getReturn(db, period, today);
			if (!current?.outstanding || !current.corrected) return 'no';
			if (seen && !sameFigures(seen, current.corrected)) return 'stale';
			db.prepare(
				`UPDATE vat_return SET supplements = json_insert(supplements, '$[#]', json(?))
				 WHERE period = ?`
			).run(
				JSON.stringify({ on: today, difference: current.outstanding.difference }),
				periodKey(period)
			);
			return 'ok';
		})
		.immediate();
}

/**
 * Takes back the last separate correction. What was declared before it stays. `seen` is
 * how many the screen showed, so that pressing twice does not take back two.
 */
export function unmarkCorrected(db: Database.Database, period: Period, seen?: number): void {
	db.prepare(
		`UPDATE vat_return SET supplements = json_remove(supplements, '$[#-1]')
		 WHERE period = ? AND json_array_length(supplements) = coalesce(?, json_array_length(supplements))`
	).run(periodKey(period), seen ?? null);
}

/**
 * Takes back the record of filing. Not when a later return corrected this period, and not
 * while a separate correction or a payment is recorded, which would be lost with it.
 */
export function unmarkFiled(db: Database.Database, period: Period): void {
	const used = db
		.prepare('SELECT 1 FROM vat_return, json_each(vat_return.included) WHERE json_each.key = ?')
		.get(periodKey(period));
	if (!used)
		db.prepare(
			`DELETE FROM vat_return WHERE period = @key AND supplements = '[]'
				AND COALESCE(paid_on, '') = ''
				AND NOT EXISTS (SELECT 1 FROM bank_line WHERE vat_period = @key)`
		).run({ key: periodKey(period) });
}

/** Whether the return of the period a date falls in was filed. */
export function isFiled(db: Database.Database, date: IsoDate): boolean {
	const find = db.prepare('SELECT 1 FROM vat_return WHERE period = ?');
	return (['month', 'quarter', 'year'] as const).some(
		(unit) => find.get(periodKey(periodOf(date, unit))) !== undefined
	);
}
