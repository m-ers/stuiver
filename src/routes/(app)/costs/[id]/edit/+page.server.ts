import { error, fail, redirect } from '@sveltejs/kit';
import {
	knownInvoices,
	MAX_RECEIPT_BYTES,
	readCostForm,
	schemeForEdit,
	supplierKept,
	toCostForm,
	type Cost
} from '#lib/cost.ts';
import { todayInTheNetherlands } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { bankLineOfCost } from '#lib/server/bank.ts';
import { vatSchemes } from '#lib/server/company.ts';
import { getCost, listCosts, listSuppliers, readReceipt, updateCost } from '#lib/server/costs.ts';
import { getDb } from '#lib/server/db.ts';
import { parseId } from '#lib/server/params.ts';
import { costScheme, schemeOn } from '#lib/vat-scheme.ts';
import type { Actions, PageServerLoad } from './$types';

/** The cost the address points to, or the "not found" page. */
function costFrom(param: string): Cost {
	const id = parseId(param);
	return (id !== null && getCost(getDb(), id)) || error(404);
}

/** The date of the cost and the scheme it is changed under, as long as the date stays in it. */
const savedScheme = (cost: Cost) => ({
	date: cost.date,
	scheme: schemeForEdit(cost, schemeOn(vatSchemes(getDb()), cost.date))
});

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
		schemes: vatSchemes(getDb()),
		saved: savedScheme(cost),
		suppliers: listSuppliers(getDb()),
		paidByBank: bankLineOfCost(getDb(), cost.id) !== null,
		invoices: knownInvoices(listCosts(getDb())),
		today: todayInTheNetherlands()
	};
};

export const actions: Actions = {
	default: async ({ params, request, locals }) => {
		const before = costFrom(params.id);
		const t = texts(locals.language);
		const form = await request.formData();
		const { values, errors, cost } = readCostForm(
			form,
			(date) => costScheme(vatSchemes(getDb()), date, savedScheme(before)),
			t
		);
		const supplierWas = String(form.get('supplierWas') ?? '');
		const receipt = await readReceipt(form.get('receipt'));
		if (receipt === 'too-large') {
			errors.receipt = t.costs.invalid.receiptTooLarge(MAX_RECEIPT_BYTES / 1024 / 1024);
		} else if (receipt === 'wrong-type') {
			errors.receipt = t.costs.invalid.receiptWrongType;
		}
		if (!cost || typeof receipt === 'string') return fail(400, { values, errors, supplierWas });
		const change = receipt ?? (form.get('removeReceipt') === '1' ? 'remove' : 'keep');
		if (!updateCost(getDb(), before.id, cost, change, supplierKept(form))) error(404);
		redirect(303, `/costs/${before.id}`);
	}
};
