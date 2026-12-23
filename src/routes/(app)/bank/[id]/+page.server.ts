import { error, fail, redirect } from '@sveltejs/kit';
import { texts } from '#lib/i18n/index.ts';
import {
	candidates,
	decide,
	getBankLine,
	suggest,
	undo,
	type BankLine,
	type Choice
} from '#lib/server/bank.ts';
import { getDb } from '#lib/server/db.ts';
import { parseId } from '#lib/server/params.ts';
import type { Actions, PageServerLoad } from './$types';

function lineFrom(param: string): BankLine {
	const id = parseId(param);
	return (id !== null && getBankLine(getDb(), id)) || error(404);
}

export const load: PageServerLoad = ({ params }) => {
	const line = lineFrom(params.id);
	return {
		line,
		suggestions: line.kind === null ? suggest(line, candidates(getDb())) : null
	};
};

/** Reads which button was pressed: "invoice:12", "cost:3", "vat". */
function choiceFrom(form: FormData): Choice | null {
	const [kind, given] = String(form.get('choice') ?? '').split(':');
	if (kind === 'vat' || kind === 'private' || kind === 'ignore') return { kind };
	// An invoice picked from the list comes in its own field.
	const id = parseId(kind === 'other' ? String(form.get('invoice') ?? '') : (given ?? null));
	if (id === null) return null;
	if (kind === 'invoice' || kind === 'other') return { kind: 'invoice', invoiceId: id };
	if (kind === 'recorded') return { kind, paymentId: id };
	if (kind === 'cost') return { kind, costId: id };
	return null;
}

export const actions: Actions = {
	decide: async ({ params, request, locals }) => {
		const t = texts(locals.language);
		const line = lineFrom(params.id);
		const choice = choiceFrom(await request.formData());
		if (!choice) return fail(400, { error: t.bank.chooseInvoice });
		const result = decide(getDb(), line.id, choice);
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
