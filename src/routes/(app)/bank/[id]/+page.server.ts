import { error, fail, redirect } from '@sveltejs/kit';
import { texts } from '#lib/i18n/index.ts';
import {
	bankIbans,
	candidates,
	decide,
	getBankLine,
	suggest,
	undo,
	type BankLine,
	type Choice
} from '#lib/server/bank.ts';
import { partsFrom, partsValue } from '#lib/server/bank-form.ts';
import { getDb } from '#lib/server/db.ts';
import { getCompany } from '#lib/server/company.ts';
import { parseId } from '#lib/server/params.ts';
import type { Actions, PageServerLoad } from './$types';

function lineFrom(param: string): BankLine {
	const id = parseId(param);
	return (id !== null && getBankLine(getDb(), id)) || error(404);
}

export const load: PageServerLoad = ({ params }) => {
	const line = lineFrom(params.id);
	const suggestions = line.kind === null ? suggest(line, candidates(getDb())) : null;
	const combination = suggestions?.combination;
	return {
		line,
		suggestions,
		combinationValue: combination ? `split:${partsValue(combination)}` : null,
		severalAccounts: bankIbans(getDb()).length > 1,
		/** Whether the other side is one of the owner's own accounts. */
		ownTransfer: [
			...bankIbans(getDb()),
			getCompany(getDb()).iban.replace(/ /g, '').toUpperCase()
		].includes(line.counterIban || '-')
	};
};

/** Reads which button was pressed: "invoice:12", "cost:3", "vat". */
function choiceFrom(form: FormData): Choice | null {
	const [kind, given] = String(form.get('choice') ?? '').split(':');
	const over = String(form.get('over') ?? '');
	if (kind === 'split') {
		const parts = partsFrom(given ?? '');
		return parts && { kind, parts, over };
	}
	if (kind === 'vat' || kind === 'private' || kind === 'ignore') return { kind };
	// An invoice picked from the list comes in its own field.
	const id = parseId(kind === 'other' ? String(form.get('invoice') ?? '') : (given ?? null));
	if (id === null) return null;
	if (kind === 'invoice' || kind === 'other') return { kind: 'invoice', invoiceId: id, over };
	if (kind === 'recorded') return { kind, paymentId: id };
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
		redirect(303, `/bank?done=saved&line=${line.id}`);
	},

	undo: async ({ params, request, locals }) => {
		const line = lineFrom(params.id);
		const seen = String((await request.formData()).get('seen') ?? '');
		if (!undo(getDb(), line.id, seen)) {
			return fail(400, { error: texts(locals.language).bank.changedMeanwhile });
		}
		redirect(303, '/bank?done=undone');
	}
};
