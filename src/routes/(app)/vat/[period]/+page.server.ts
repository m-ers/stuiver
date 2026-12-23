import { error, redirect } from '@sveltejs/kit';
import { todayInTheNetherlands } from '#lib/dates.ts';
import { getDb } from '#lib/server/db.ts';
import {
	getReturn,
	markCorrected,
	markFiled,
	unmarkCorrected,
	unmarkFiled
} from '#lib/server/vat-returns.ts';
import type { VatReturn } from '#lib/tax/vat-return.ts';
import { parsePeriod, periodDates, periodDueDate, periodKey } from '#lib/vat-period.ts';
import type { Actions, PageServerLoad } from './$types';

/** The period the address points to, or the "not found" page. */
const periodFrom = (param: string) => parsePeriod(param) ?? error(404);

export const load: PageServerLoad = ({ params, url }) => {
	const period = periodFrom(params.period);
	const today = todayInTheNetherlands();
	const { from, to } = periodDates(period);
	return {
		result: getReturn(getDb(), period, today) ?? error(404),
		from,
		to,
		over: today > to,
		stale: url.searchParams.has('stale'),
		due: periodDueDate(period)
	};
};

/** What the screen showed, as sent along with a button. */
async function seenBy(request: Request): Promise<unknown> {
	const raw = (await request.formData()).get('seen');
	try {
		return JSON.parse(String(raw));
	} catch {
		error(400);
	}
}

export const actions: Actions = {
	file: async ({ params, request }) => {
		const period = periodFrom(params.period);
		const seen = (await seenBy(request)) as VatReturn;
		const result = markFiled(getDb(), period, todayInTheNetherlands(), seen);
		redirect(303, `/vat/${periodKey(period)}${result === 'stale' ? '?stale' : ''}`);
	},
	correct: async ({ params, request }) => {
		const period = periodFrom(params.period);
		const seen = (await seenBy(request)) as VatReturn;
		const result = markCorrected(getDb(), period, todayInTheNetherlands(), seen);
		redirect(303, `/vat/${periodKey(period)}${result === 'stale' ? '?stale' : ''}`);
	},
	uncorrect: async ({ params, request }) => {
		const period = periodFrom(params.period);
		const count = Number((await request.formData()).get('separate'));
		unmarkCorrected(getDb(), period, count);
		redirect(303, `/vat/${periodKey(period)}`);
	},
	unfile: ({ params }) => {
		const period = periodFrom(params.period);
		unmarkFiled(getDb(), period);
		redirect(303, `/vat/${periodKey(period)}`);
	}
};
