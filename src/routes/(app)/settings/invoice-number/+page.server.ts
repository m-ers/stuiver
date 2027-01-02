import { fail, redirect } from '@sveltejs/kit';
import { todayInTheNetherlands, yearOf } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { parseSequence } from '#lib/invoice.ts';
import { getDb } from '#lib/server/db.ts';
import { canSetSequence, numberSeries, setNextSequence } from '#lib/server/invoices.ts';
import { returnPath } from '#lib/server/params.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * The numbers that can be set: those of this year, or those of last year when a draft of
 * that year asks for them and it has no invoices yet.
 */
function seriesFor(asked: string | null) {
	const today = todayInTheNetherlands();
	const last = yearOf(today) - 1;
	const meant = asked === String(last) && canSetSequence(getDb(), last, today);
	return numberSeries(getDb(), meant ? last : yearOf(today));
}

export const load: PageServerLoad = ({ url }) => ({
	series: seriesFor(url.searchParams.get('year'))
});

export const actions: Actions = {
	default: async ({ request, locals, url }) => {
		const t = texts(locals.language).invoiceNumber;
		const form = await request.formData();
		// A screen that was left open over New Year shows last year, which only a draft can ask
		// for: show this year instead.
		const current = seriesFor(url.searchParams.get('year'));
		if (form.get('year') !== String(current.year)) redirect(303, '/settings/invoice-number');
		const raw = form.get('next');
		const value = typeof raw === 'string' ? raw.trim() : '';

		const sequence = parseSequence(value);
		if (sequence === null) return fail(400, { value, error: t.invalid });
		if (sequence !== current.nextSequence && !setNextSequence(getDb(), current.year, sequence)) {
			// Only a number at or before the last one used is refused, so there is a last one.
			return fail(400, {
				value,
				error: t.tooLow(numberSeries(getDb(), current.year).lastUsed ?? '')
			});
		}
		const back = returnPath(url);
		if (back) redirect(303, back);
		return { saved: numberSeries(getDb(), current.year).next };
	}
};
