import { error, redirect } from '@sveltejs/kit';
import { todayInTheNetherlands } from '#lib/dates.ts';
import { getDb } from '#lib/server/db.ts';
import { getReturn, markFiled, unmarkFiled } from '#lib/server/vat-returns.ts';
import { hasRules, rulesFor } from '#lib/tax/rules/index.ts';
import { parsePeriod, periodDates, periodDueDate, periodKey } from '#lib/vat-period.ts';
import type { Actions, PageServerLoad } from './$types';

/** The period the address points to, or the "not found" page. */
const periodFrom = (param: string) => parsePeriod(param) ?? error(404);

export const load: PageServerLoad = ({ params }) => {
	const period = periodFrom(params.period);
	const today = todayInTheNetherlands();
	const { from, to } = periodDates(period);
	const rules = hasRules(period.year) ? rulesFor(period.year) : null;
	return {
		result: getReturn(getDb(), period, today) ?? error(404),
		from,
		to,
		over: today > to,
		due: periodDueDate(period),
		correctionLimit: rules?.vatCorrectionLimit ?? null
	};
};

export const actions: Actions = {
	file: ({ params }) => {
		const period = periodFrom(params.period);
		markFiled(getDb(), period, todayInTheNetherlands());
		redirect(303, `/vat/${periodKey(period)}`);
	},
	unfile: ({ params }) => {
		const period = periodFrom(params.period);
		unmarkFiled(getDb(), period);
		redirect(303, `/vat/${periodKey(period)}`);
	}
};
