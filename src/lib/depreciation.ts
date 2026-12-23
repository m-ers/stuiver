import { yearOf, type IsoDate } from './dates.ts';
import { roundHalfUp, type Cents } from './money.ts';
import { rulesFor } from './tax/rules/index.ts';

/*
  Depreciation (afschrijven): a purchase that is used for more than a year does not count as
  cost all at once, but a part of it in each year.

  Every year the same part is depreciated, (cost - residual value) / years of use, but no
  more than a share of the cost that the tax rules set (20%). In the first year only the
  months in use count, the month of purchase included. It stops at the residual value. With
  fewer than five years of use the 20% limit makes it take longer than those years.

  Selling or scrapping before the end is not handled.
*/

export type Depreciation = {
	/** How many years it will be used. */
	years: number;
	/** What it is still worth after those years. */
	residualValue: Cents;
};

export const DEFAULT_YEARS = 5;
export const MIN_YEARS = 2;
export const MAX_YEARS = 50;

/**
 * A purchase that is depreciated: when it was bought, and what it cost the business, which
 * is without the VAT it could deduct.
 */
export type Asset = Depreciation & { date: IsoDate; cost: Cents };

/** Whether a purchase of this amount, used for more than a year, is to be depreciated. */
export const isDepreciable = (cost: Cents, year: number): boolean =>
	cost >= rulesFor(year).depreciation.threshold;

const monthOf = (date: IsoDate) => Number(date.slice(5, 7));

/**
 * What has been depreciated after a number of months. Counting from the start, and not
 * adding up rounded years, makes the years add up to the cent.
 */
function depreciatedAfter(asset: Asset, months: number): Cents {
	const { cost, residualValue, years } = asset;
	const { maxRateBasisPoints } = rulesFor(yearOf(asset.date)).depreciation;
	const whole = cost - residualValue;
	if (months <= 0 || whole <= 0) return 0;
	return Math.min(
		whole,
		roundHalfUp(whole * months, years * 12),
		roundHalfUp(cost * maxRateBasisPoints * months, 10_000 * 12)
	);
}

/** The months in use at the end of a year. */
const monthsAtEndOf = (asset: Asset, year: number) =>
	(year - yearOf(asset.date)) * 12 + 13 - monthOf(asset.date);

export type DepreciationYear = {
	year: number;
	amount: Cents;
	/** What is left of the cost at the end of the year. */
	bookValue: Cents;
};

/** What is depreciated in each year, from the year of purchase until the residual value. */
export function depreciationSchedule(asset: Asset): DepreciationYear[] {
	const whole = asset.cost - asset.residualValue;
	const schedule: DepreciationYear[] = [];
	let done = 0;
	for (let year = yearOf(asset.date); done < whole; year++) {
		const after = depreciatedAfter(asset, monthsAtEndOf(asset, year));
		schedule.push({ year, amount: after - done, bookValue: asset.cost - after });
		done = after;
	}
	return schedule;
}

/** The last day of a month, counted from 0 for January of the given year. */
const endOfMonth = (year: number, month: number): IsoDate =>
	new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10);

export type DepreciationMonth = {
	/** The last day of the month, or today for the month that is running. */
	date: IsoDate;
	amount: Cents;
	/** What is left of the cost after this month. */
	bookValue: Cents;
};

/**
 * The depreciation as it stands today, month by month from the month of purchase up to and
 * including this one, so that the books are right for any month, quarter or year. The
 * months of a year add up to what `depreciationSchedule` gives for it.
 */
export function depreciationToDate(asset: Asset, today: IsoDate): DepreciationMonth[] {
	if (asset.date > today) return [];
	const year = yearOf(asset.date);
	const first = monthOf(asset.date) - 1;
	const running = (yearOf(today) - year) * 12 + monthOf(today) - 1 - first;
	const whole = asset.cost - asset.residualValue;
	const made: DepreciationMonth[] = [];
	let done = 0;
	for (let month = 0; month <= running && done < whole; month++) {
		const after = depreciatedAfter(asset, month + 1);
		const date = month === running ? today : endOfMonth(year, first + month);
		made.push({ date, amount: after - done, bookValue: asset.cost - after });
		done = after;
	}
	return made;
}
