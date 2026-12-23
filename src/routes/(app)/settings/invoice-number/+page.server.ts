import { fail, redirect } from '@sveltejs/kit';
import { todayInTheNetherlands, yearOf } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { parseSequence } from '#lib/invoice.ts';
import { getDb } from '#lib/server/db.ts';
import { numberSeries, setNextSequence } from '#lib/server/invoices.ts';
import type { Actions, PageServerLoad } from './$types';

/** The numbers of this year: the only series that can be set. */
const series = () => numberSeries(getDb(), yearOf(todayInTheNetherlands()));

export const load: PageServerLoad = () => ({ series: series() });

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const t = texts(locals.language).invoiceNumber;
		const current = series();
		const form = await request.formData();
		// A screen that was left open over New Year shows last year: show this year instead.
		if (form.get('year') !== String(current.year)) redirect(303, '/settings/invoice-number');
		const raw = form.get('next');
		const value = typeof raw === 'string' ? raw.trim() : '';

		const sequence = parseSequence(value);
		if (sequence === null) return fail(400, { value, error: t.invalid });
		if (sequence !== current.nextSequence && !setNextSequence(getDb(), current.year, sequence)) {
			// Only a number at or before the last one used is refused, so there is a last one.
			return fail(400, { value, error: t.tooLow(series().lastUsed ?? '') });
		}
		return { saved: series().next };
	}
};
