import { fail, redirect } from '@sveltejs/kit';
import { isIsoDate, parseDateInput, todayInTheNetherlands } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { formatAmountInput, parseMoney } from '#lib/money.ts';
import { getOpening, setOpening, suggestedOpening } from '#lib/server/bank.ts';
import { getDb } from '#lib/server/db.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const db = getDb();
	const set = getOpening(db);
	const shown = set ?? suggestedOpening(db);
	return {
		isSet: set !== null,
		suggested: !set && shown !== null,
		date: shown?.date ?? '',
		amount: shown ? formatAmountInput(shown.amount, texts(locals.language).locale) : '',
		today: todayInTheNetherlands()
	};
};

export const actions: Actions = {
	save: async ({ request, locals }) => {
		const t = texts(locals.language);
		const form = await request.formData();
		const text = (name: string) => String(form.get(name) ?? '').trim();
		const today = todayInTheNetherlands();
		const date = parseDateInput(text('date'), today) ?? text('date');
		const amount = parseMoney(text('amount'));
		const errors: { date?: string; amount?: string } = {};
		if (!isIsoDate(date)) errors.date = t.costs.invalid.date;
		else if (date > today) errors.date = t.costs.invalid.dateInFuture;
		if (amount === null) errors.amount = t.costs.invalid.amount;
		if (errors.date || errors.amount || amount === null) {
			return fail(400, { errors, date, amount: text('amount') });
		}
		setOpening(getDb(), { date, amount });
		redirect(303, '/bank');
	},

	remove: () => {
		setOpening(getDb(), null);
		redirect(303, '/bank');
	}
};
