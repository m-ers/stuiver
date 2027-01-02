import { error, fail, redirect } from '@sveltejs/kit';
import { MAX_TEXT_LENGTH } from '#lib/client.ts';
import { emptyCostForm, knownCosts, MAX_RECEIPT_BYTES, readCostForm } from '#lib/cost.ts';
import { todayInTheNetherlands } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { formatAmountInput, formatMoney } from '#lib/money.ts';
import { nameKey } from '#lib/plain-text.ts';
import { listAfter } from '#lib/server/bank-form.ts';
import { decideNewCost, getBankLine, type BankLine } from '#lib/server/bank.ts';
import { vatSchemeOn, vatSchemes } from '#lib/server/company.ts';
import { listCosts, listSuppliers, readReceipt } from '#lib/server/costs.ts';
import { getDb } from '#lib/server/db.ts';
import { parseId } from '#lib/server/params.ts';
import { isFiled } from '#lib/server/vat-returns.ts';
import type { Actions, PageServerLoad } from './$types';

function openLine(param: string): BankLine {
	const id = parseId(param);
	const line = (id !== null && getBankLine(getDb(), id)) || error(404);
	if (line.kind !== null) redirect(303, `/bank/${line.id}`);
	return line;
}

export const load: PageServerLoad = ({ params, locals }) => {
	const db = getDb();
	const line = openLine(params.id);
	const today = todayInTheNetherlands();
	// What was entered for this supplier before is likely right again.
	const before = listCosts(db).find((cost) => nameKey(cost.supplier) === nameKey(line.name));
	const values = {
		...emptyCostForm(line.date < today ? line.date : today),
		// There is often no receipt at hand here, and banks and insurers charge no VAT: a rate
		// that nobody chose would have VAT deducted that was never paid.
		vat: '',
		supplier: line.name.slice(0, MAX_TEXT_LENGTH),
		description: line.description.slice(0, 200),
		total: formatAmountInput(-line.amount, texts(locals.language).locale),
		...(before && { category: before.category, vat: before.vat })
	};
	return {
		id: line.id,
		values,
		schemes: vatSchemes(db),
		suppliers: listSuppliers(db),
		known: knownCosts(listCosts(db)),
		filed: isFiled(db, values.date),
		today
	};
};

export const actions: Actions = {
	default: async ({ params, request, locals }) => {
		const db = getDb();
		const t = texts(locals.language);
		const line = openLine(params.id);
		const form = await request.formData();
		// It is on the business account: that is what the line says.
		form.set('paidWith', 'business');
		const { values, errors, cost } = readCostForm(form, (date) => vatSchemeOn(db, date), t);
		const receipt = await readReceipt(form.get('receipt'));
		if (receipt === 'too-large') {
			errors.receipt = t.costs.invalid.receiptTooLarge(MAX_RECEIPT_BYTES / 1024 / 1024);
		} else if (receipt === 'wrong-type') {
			errors.receipt = t.costs.invalid.receiptWrongType;
		}
		if (cost && cost.total !== -line.amount) {
			errors.total = t.bank.amountDiffers(formatMoney(-line.amount, t.locale));
		}
		if (!cost || errors.total || typeof receipt === 'string') {
			return fail(400, { values, errors });
		}
		if (!decideNewCost(db, line.id, cost, receipt).ok) redirect(303, `/bank/${line.id}`);
		redirect(303, listAfter(line.id));
	}
};
