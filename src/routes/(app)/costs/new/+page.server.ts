import { fail, redirect } from '@sveltejs/kit';
import { emptyCostForm, MAX_RECEIPT_BYTES, readCostForm } from '#lib/cost.ts';
import { todayInTheNetherlands } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { getCompany } from '#lib/server/company.ts';
import { createCost, listSuppliers, readReceipt } from '#lib/server/costs.ts';
import { getDb } from '#lib/server/db.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const db = getDb();
	const today = todayInTheNetherlands();
	return {
		values: emptyCostForm(today),
		scheme: getCompany(db).vatScheme,
		suppliers: listSuppliers(db),
		today
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const db = getDb();
		const t = texts(locals.language);
		const form = await request.formData();
		const { values, errors, cost } = readCostForm(form, getCompany(db).vatScheme, t);
		const receipt = await readReceipt(form.get('receipt'));
		if (receipt === 'too-large') {
			errors.receipt = t.costs.invalid.receiptTooLarge(MAX_RECEIPT_BYTES / 1024 / 1024);
		} else if (receipt === 'wrong-type') {
			errors.receipt = t.costs.invalid.receiptWrongType;
		}
		if (!cost || typeof receipt === 'string') return fail(400, { values, errors });
		createCost(db, cost, receipt);
		redirect(303, '/costs?done=added');
	}
};
