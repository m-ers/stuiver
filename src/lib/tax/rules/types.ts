/** Where a figure comes from, so that anyone can check it. */
export type Source = {
	/** Who published it and under which title. */
	title: string;
	url: string;
	/** The day it was read, as YYYY-MM-DD. */
	read: string;
	/** The sentence the figure was taken from. */
	quote: string;
};

/**
 * Figures for the profit in the income tax return. They are only the figures: the
 * conditions below are not worked out anywhere in Stuiver.
 *
 * Sources: Belastingdienst, "Zelfstandigenaftrek 2026", "Mkb-winstvrijstelling 2026" and
 * "Urencriterium" (read 23 December 2026). Their addresses are in `2026.ts`.
 */
export type ProfitRules = {
	/**
	 * Mkb-winstvrijstelling: the share of the profit that is not taxed, in hundredths of a
	 * percent. It is taken from what is left of the profit after the ondernemersaftrek, of
	 * which the zelfstandigenaftrek is a part.
	 */
	smeExemptionBasisPoints: number;
	/**
	 * Zelfstandigenaftrek in cents, for those who meet the hours criterion and have not
	 * reached the AOW age at the start of the calendar year. Whoever has reached it by then
	 * gets half. It cannot be more than the profit before the ondernemersaftrek, except for
	 * those who get the startersaftrek: an extra deduction for starters, on top of this one.
	 */
	selfEmployedDeduction: number;
	/**
	 * Urencriterium: the least number of hours to spend on the business in a calendar year,
	 * also when it started or stopped during the year. Usually you also have to spend more
	 * time on the business than on other work, such as a job. That second condition does not
	 * apply to those who were not in business in one of the five years before.
	 */
	hoursCriterion: number;
};

/**
 * Figures for depreciation (afschrijven) of a purchase that is used for more than a year.
 */
export type DepreciationRules = {
	/**
	 * From this amount in cents on, such a purchase has to be depreciated. It is the amount
	 * without the VAT that can be deducted.
	 */
	threshold: number;
	/** The most that may be depreciated in a year, in hundredths of a percent of the cost. */
	maxRateBasisPoints: number;
};

/**
 * The tax figures of one calendar year. Every figure has its official source next to
 * it under `sources`. Amounts are in cents.
 */
export type TaxRules = {
	year: number;
	/**
	 * "provisional" while the Belastingdienst has not published all figures of the year:
	 * what is known was taken from pages that name no year.
	 */
	status: 'final' | 'provisional';
	/** VAT rates in whole percents. */
	vatRates: { high: number; low: number };
	/** The turnover per calendar year up to which the small-business scheme (KOR) applies. */
	korTurnoverLimit: number;
	/** A mistake in a filed VAT return up to this amount goes into the next return. */
	vatCorrectionLimit: number;
	/** Null while the figures of the year are not published. */
	profit: ProfitRules | null;
	depreciation: DepreciationRules;
	/**
	 * Up to this amount in cents, VAT included, a simplified invoice such as a till receipt
	 * is enough to deduct the VAT. Above it a full invoice is needed.
	 */
	simplifiedInvoiceLimit: number;
	sources: {
		vatRates: Source;
		korTurnoverLimit: Source;
		vatCorrectionLimit: Source;
		profit: Record<keyof ProfitRules, Source> | null;
		/** Not read at the source yet, so without a day of reading and a quote. */
		depreciation: Pick<Source, 'title' | 'url'>[];
	};
};
