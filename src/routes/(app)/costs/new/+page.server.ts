import { error, fail, redirect } from '@sveltejs/kit';
import {
	copyCostForm,
	emptyCostForm,
	knownInvoices,
	MAX_RECEIPT_BYTES,
	readCostForm
} from '#lib/cost.ts';
import { todayInTheNetherlands } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { vatSchemeOn, vatSchemes } from '#lib/server/company.ts';
import { isEmptyDraft, saveDraft } from '#lib/server/cost-drafts.ts';
import { createCost, getCost, listCosts, listSuppliers, readReceipt } from '#lib/server/costs.ts';
import { getDb } from '#lib/server/db.ts';
import { schemeOn } from '#lib/vat-scheme.ts';
import { parseId } from '#lib/server/params.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url, locals }) => {
	const db = getDb();
	const today = todayInTheNetherlands();
	const schemes = vatSchemes(db);
	// "?copy=" starts from an earlier cost. Nothing is stored until the form is saved.
	const asked = url.searchParams.get('copy');
	const id = parseId(asked);
	const source = id === null ? undefined : getCost(db, id);
	if (asked !== null && !source) error(404);
	return {
		values: source
			? copyCostForm(source, schemeOn(schemes, today), texts(locals.language).locale, today)
			: emptyCostForm(today),
		back: source ? `/costs/${source.id}` : '/costs',
		schemes,
		suppliers: listSuppliers(db),
		invoices: knownInvoices(listCosts(db)),
		today
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const db = getDb();
		const t = texts(locals.language);
		const form = await request.formData();
		const { values, errors, cost } = readCostForm(form, (date) => vatSchemeOn(db, date), t);
		const receipt = await readReceipt(form.get('receipt'));
		if (receipt === 'too-large') {
			errors.receipt = t.costs.invalid.receiptTooLarge(MAX_RECEIPT_BYTES / 1024 / 1024);
		} else if (receipt === 'wrong-type') {
			errors.receipt = t.costs.invalid.receiptWrongType;
		}
		if (form.has('draft') && typeof receipt !== 'string') {
			if (isEmptyDraft(values, receipt !== null)) {
				return fail(400, { values, errors: { supplier: t.costs.draftEmpty } });
			}
			saveDraft(db, null, values, receipt ?? 'keep');
			redirect(303, '/costs?done=draft');
		}
		if (!cost || typeof receipt === 'string') return fail(400, { values, errors });
		createCost(db, cost, receipt);
		redirect(303, '/costs?done=added');
	}
};
