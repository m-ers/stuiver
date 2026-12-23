import { error, fail, redirect } from '@sveltejs/kit';
import type { VatScheme } from '#lib/company.ts';
import { isOwedHere, MAX_RECEIPT_BYTES, readCostForm, toCostForm, type Cost } from '#lib/cost.ts';
import { todayInTheNetherlands } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { getCompany } from '#lib/server/company.ts';
import { getCost, listSuppliers, readReceipt, updateCost } from '#lib/server/costs.ts';
import { getDb } from '#lib/server/db.ts';
import { parseId } from '#lib/server/params.ts';
import type { Actions, PageServerLoad } from './$types';

/** The cost the address points to, or the "not found" page. */
function costFrom(param: string): Cost {
	const id = parseId(param);
	return (id !== null && getCost(getDb(), id)) || error(404);
}

/**
 * Changing an old cost follows the scheme it was saved under, so that a later change of
 * scheme neither drops VAT that was deducted nor deducts VAT that was not. A cost that
 * holds no VAT says nothing about that, and follows the scheme of now.
 */
function schemeFor(cost: Cost): VatScheme {
	const current = getCompany(getDb()).vatScheme;
	if (cost.vat === 'none') return current;
	// Owed here and not deducted: saved by a business that deducts nothing.
	const without =
		isOwedHere(cost.vat) && cost.deductibleVat === 0 && cost.category !== 'hospitality';
	if (!without) return 'standard';
	return current === 'standard' ? 'kor' : current;
}

export const load: PageServerLoad = ({ params, locals }) => {
	const cost = costFrom(params.id);
	return {
		id: cost.id,
		supplier: cost.supplier,
		values: toCostForm(cost, texts(locals.language).locale),
		receipt: cost.receipt && {
			name: cost.receipt.name,
			type: cost.receipt.type,
			href: `/costs/${cost.id}/receipt`
		},
		scheme: schemeFor(cost),
		suppliers: listSuppliers(getDb()),
		today: todayInTheNetherlands()
	};
};

export const actions: Actions = {
	default: async ({ params, request, locals }) => {
		const before = costFrom(params.id);
		const t = texts(locals.language);
		const form = await request.formData();
		const { values, errors, cost } = readCostForm(form, schemeFor(before), t);
		const receipt = await readReceipt(form.get('receipt'));
		if (receipt === 'too-large') {
			errors.receipt = t.costs.invalid.receiptTooLarge(MAX_RECEIPT_BYTES / 1024 / 1024);
		} else if (receipt === 'wrong-type') {
			errors.receipt = t.costs.invalid.receiptWrongType;
		}
		if (!cost || typeof receipt === 'string') return fail(400, { values, errors });
		const change = receipt ?? (form.get('removeReceipt') === '1' ? 'remove' : 'keep');
		if (!updateCost(getDb(), before.id, cost, change)) error(404);
		redirect(303, `/costs/${before.id}`);
	}
};
