import { error, fail, redirect } from '@sveltejs/kit';
import { parseDateInput, todayInTheNetherlands } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { vatSchemes } from '#lib/server/company.ts';
import { getDb } from '#lib/server/db.ts';
import {
	getReturn,
	markCorrected,
	markDeclared,
	markFiled,
	setReturnPaid,
	unmarkCorrected,
	unmarkFiled
} from '#lib/server/vat-returns.ts';
import type { VatReturn } from '#lib/tax/vat-return.ts';
import { parsePeriod, periodDates, periodDueDate, periodKey } from '#lib/vat-period.ts';
import { standardWithin } from '#lib/vat-scheme.ts';
import type { Actions, PageServerLoad } from './$types';

/** The period the address points to, or the "not found" page. */
const periodFrom = (param: string) => parsePeriod(param) ?? error(404);

export const load: PageServerLoad = ({ params, url }) => {
	const period = periodFrom(params.period);
	const today = todayInTheNetherlands();
	const { from, to } = periodDates(period);
	const result = getReturn(getDb(), period, today) ?? error(404);
	return {
		result,
		today,
		from,
		to,
		over: today > to,
		stale: url.searchParams.has('stale'),
		due: periodDueDate(period),
		/** Whether private use has to go with this return: see box 1d in vat-return.ts. */
		privateUse:
			!result.filed && to.endsWith('-12-31') && standardWithin(vatSchemes(getDb()), from, to)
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
	declared: async ({ params, request }) => {
		const period = periodFrom(params.period);
		const seen = (await seenBy(request)) as VatReturn;
		const result = markDeclared(getDb(), period, todayInTheNetherlands(), seen);
		redirect(303, `/vat/${periodKey(period)}${result === 'stale' ? '?stale' : ''}`);
	},
	pay: async ({ params, request, locals }) => {
		const period = periodFrom(params.period);
		const today = todayInTheNetherlands();
		const typed = String((await request.formData()).get('paidDate') ?? '');
		const date = parseDateInput(typed, today);
		const t = texts(locals.language).costs.invalid;
		if (!date) return fail(400, { paidDate: typed, error: t.date });
		if (date > today) return fail(400, { paidDate: typed, error: t.dateInFuture });
		setReturnPaid(getDb(), period, date);
		redirect(303, `/vat/${periodKey(period)}`);
	},
	unpay: ({ params }) => {
		const period = periodFrom(params.period);
		setReturnPaid(getDb(), period, null);
		redirect(303, `/vat/${periodKey(period)}`);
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
