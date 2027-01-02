import { error, fail, redirect } from '@sveltejs/kit';
import { texts } from '#lib/i18n/index.ts';
import {
	decide,
	getBankLine,
	suggestionsFor,
	undo,
	type BankLine,
	type Choice
} from '#lib/server/bank.ts';
import { choiceValue, listAfter, partsFrom, partsValue } from '#lib/server/bank-form.ts';
import { listAccounts } from '#lib/server/bank-accounts.ts';
import { getDb } from '#lib/server/db.ts';
import { parseId } from '#lib/server/params.ts';
import type { Actions, PageServerLoad } from './$types';

function lineFrom(param: string): BankLine {
	const id = parseId(param);
	return (id !== null && getBankLine(getDb(), id)) || error(404);
}

export const load: PageServerLoad = ({ params }) => {
	const db = getDb();
	const line = lineFrom(params.id);
	const { found, proposal } = line.kind === null ? suggestionsFor(db, line) : {};
	const combination = found?.combination;
	return {
		line,
		suggestions: found ?? null,
		/** The choice that is proposed: its button is the main one. */
		proposed: choiceValue(proposal),
		combinationValue: combination ? `split:${partsValue(combination)}` : null,
		accounts: listAccounts(db)
	};
};

/** Reads which button was pressed: "invoice:12", "cost:3", "vat", "vat:2026-4". */
function choiceFrom(form: FormData): Choice | null {
	const [kind, given] = String(form.get('choice') ?? '').split(':');
	const over = String(form.get('over') ?? '');
	if (kind === 'split') {
		const parts = partsFrom(given ?? '');
		return parts && { kind, parts, over };
	}
	if (kind === 'vat') return { kind, period: given };
	if (kind === 'private' || kind === 'ignore') return { kind };
	// An invoice picked from the list comes in its own field.
	const id = parseId(kind === 'other' ? String(form.get('invoice') ?? '') : (given ?? null));
	if (id === null) return null;
	if (kind === 'invoice' || kind === 'other') return { kind: 'invoice', invoiceId: id, over };
	if (kind === 'recorded') return { kind, paymentId: id };
	if (kind === 'transfer') return { kind, accountId: id };
	if (kind === 'cost') return { kind, costId: id };
	return null;
}

export const actions: Actions = {
	decide: async ({ params, request, locals }) => {
		const t = texts(locals.language);
		const line = lineFrom(params.id);
		const form = await request.formData();
		const choice = choiceFrom(form);
		if (!choice) return fail(400, { error: t.bank.chooseInvoice });
		const result = decide(getDb(), line.id, choice);
		if (!result.ok && result.reason === 'more-than-open') {
			const { over, confirm } = result;
			// The same buttons again, now with a yes.
			const again = {
				choice: String(form.get('choice')),
				invoice: String(form.get('invoice') ?? '')
			};
			return fail(400, { question: { over, confirm, ...again } });
		}
		if (!result.ok) {
			return fail(400, {
				error: result.reason === 'changed-meanwhile' ? t.bank.changedMeanwhile : t.bank.notPossible
			});
		}
		redirect(303, listAfter(line.id));
	},

	undo: async ({ params, request, locals }) => {
		const line = lineFrom(params.id);
		const seen = String((await request.formData()).get('seen') ?? '');
		if (!undo(getDb(), line.id, seen)) {
			return fail(400, { error: texts(locals.language).bank.changedMeanwhile });
		}
		redirect(303, listAfter(line.id, 'undone'));
	}
};
