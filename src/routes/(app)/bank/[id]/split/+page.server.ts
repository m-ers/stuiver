import { error, fail, redirect } from '@sveltejs/kit';
import { namesAlike } from '#lib/bank/match.ts';
import { texts } from '#lib/i18n/index.ts';
import { formatAmountInput, formatMoney, parseMoney } from '#lib/money.ts';
import { partFrom, partKey } from '#lib/server/bank-form.ts';
import { candidates, decide, getBankLine, suggest, type BankLine } from '#lib/server/bank.ts';
import { getDb } from '#lib/server/db.ts';
import { parseId } from '#lib/server/params.ts';
import type { Actions, PageServerLoad } from './$types';

function openLine(param: string): BankLine {
	const id = parseId(param);
	const line = (id !== null && getBankLine(getDb(), id)) || error(404);
	if (line.kind !== null) redirect(303, `/bank/${line.id}`);
	return line;
}

export const load: PageServerLoad = ({ params, locals }) => {
	const line = openLine(params.id);
	const { locale } = texts(locals.language);
	const found = suggest(line, candidates(getDb()));
	const suggested = new Map(found.combination?.map((one) => [partKey(one), one]));
	const rank = (one: (typeof found.otherInvoices)[number]) =>
		suggested.has(partKey(one)) ? 0 : namesAlike(line.name, one.clientName) ? 1 : 2;
	const rows = [...found.otherInvoices, ...found.recorded]
		.sort((a, b) => rank(a) - rank(b) || a.number.localeCompare(b.number))
		.map((one) => ({
			key: partKey(one),
			number: one.number,
			clientName: one.clientName,
			/** What is open or owed, or what was entered by hand on `date`. */
			amount: Math.abs(one.amount),
			date: one.paymentId === null ? null : one.date
		}));
	return {
		id: line.id,
		amount: line.amount,
		name: line.name,
		description: line.description,
		rows,
		suggested: Object.fromEntries(
			[...suggested].map(([key, one]) => [key, formatAmountInput(Math.abs(one.amount), locale)])
		)
	};
};

export const actions: Actions = {
	default: async ({ params, request, locals }) => {
		const t = texts(locals.language);
		const line = openLine(params.id);
		const form = await request.formData();
		/** What was ticked and typed, to show it again. */
		const sent: Record<string, string> = {};
		const parts = form.getAll('part').map((given) => {
			const key = String(given);
			sent[key] = String(form.get(`amount:${key}`) ?? '').trim();
			// Typed without a minus sign, also for money that goes back.
			const typed = parseMoney(sent[key]);
			return partFrom(key, typed !== null && typed > 0 ? Math.sign(line.amount) * typed : null);
		});
		const refuse = (message: string) => fail(400, { sent, error: message, question: null });
		if (parts.length === 0 || !parts.every((part) => part !== null)) {
			return refuse(t.bank.partsMissing);
		}
		const over = String(form.get('over') ?? '');
		const result = decide(getDb(), line.id, { kind: 'split', parts, over });
		if (result.ok) redirect(303, `/bank?done=saved&line=${line.id}`);
		switch (result.reason) {
			case 'more-than-open':
				return fail(400, {
					sent,
					error: null,
					question: { over: result.over, confirm: result.confirm }
				});
			case 'does-not-add-up':
				return refuse(t.bank.doesNotAddUp(formatMoney(Math.abs(line.amount), t.locale)));
			case 'changed-meanwhile':
				return refuse(t.bank.changedMeanwhile);
			default:
				return refuse(t.bank.notPossible);
		}
	}
};
