import { error, fail, redirect } from '@sveltejs/kit';
import {
	emptyCostForm,
	knownCosts,
	MAX_RECEIPT_BYTES,
	readCostForm,
	supplierKept
} from '#lib/cost.ts';
import { todayInTheNetherlands } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { vatSchemeOn, vatSchemes } from '#lib/server/company.ts';
import {
	completeDraft,
	deleteDraft,
	getDraft,
	isEmptyDraft,
	saveDraft,
	type CostDraft
} from '#lib/server/cost-drafts.ts';
import { listCosts, listSuppliers, readReceipt } from '#lib/server/costs.ts';
import { getDb } from '#lib/server/db.ts';
import { parseId } from '#lib/server/params.ts';
import type { Actions, PageServerLoad } from './$types';

function draftFrom(param: string): CostDraft {
	const id = parseId(param);
	return (id !== null && getDraft(getDb(), id)) || error(404);
}

export const load: PageServerLoad = ({ params }) => {
	const draft = draftFrom(params.id);
	const db = getDb();
	const today = todayInTheNetherlands();
	return {
		id: draft.id,
		values: { ...emptyCostForm(today), ...draft.values },
		receipt: draft.receipt && { ...draft.receipt, href: `/costs/drafts/${draft.id}/receipt` },
		schemes: vatSchemes(db),
		suppliers: listSuppliers(db),
		known: knownCosts(listCosts(db)),
		today
	};
};

// One form saves, keeps as a draft or removes: the button that was used says which.
export const actions: Actions = {
	default: async ({ params, request, locals }) => {
		const draft = draftFrom(params.id);
		const db = getDb();
		const t = texts(locals.language);
		const form = await request.formData();
		if (form.has('discard')) {
			deleteDraft(db, draft.id);
			redirect(303, '/costs?done=removed');
		}
		const { values, errors, cost } = readCostForm(form, (date) => vatSchemeOn(db, date), t);
		const supplierWas = String(form.get('supplierWas') ?? '');
		const kept = supplierKept(form);
		const receipt = await readReceipt(form.get('receipt'));
		if (receipt === 'too-large') {
			errors.receipt = t.costs.invalid.receiptTooLarge(MAX_RECEIPT_BYTES / 1024 / 1024);
		} else if (receipt === 'wrong-type') {
			errors.receipt = t.costs.invalid.receiptWrongType;
		}
		if (typeof receipt === 'string') return fail(400, { values, errors, supplierWas });
		const change = receipt ?? (form.get('removeReceipt') === '1' ? 'remove' : 'keep');
		if (form.has('draft')) {
			const hasReceipt = change === 'keep' ? draft.receipt !== null : change !== 'remove';
			if (isEmptyDraft(values, hasReceipt)) {
				return fail(400, { values, errors: { supplier: t.costs.draftEmpty }, supplierWas });
			}
			saveDraft(db, draft.id, values, change, { kept });
			redirect(303, '/costs?done=draft');
		}
		if (!cost) return fail(400, { values, errors, supplierWas });
		const id = completeDraft(db, draft.id, cost, change, kept);
		if (id === null) error(404);
		redirect(303, `/costs?done=added&id=${id}`);
	}
};
