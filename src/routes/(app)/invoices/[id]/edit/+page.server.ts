import { error, fail, redirect } from '@sveltejs/kit';
import { todayInTheNetherlands } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import type { Invoice } from '#lib/invoice.ts';
import { getDb } from '#lib/server/db.ts';
import { invoiceFormContext, saveInvoiceForm, toInvoiceForm } from '#lib/server/invoice-form.ts';
import { getInvoice } from '#lib/server/invoices.ts';
import { parseId } from '#lib/server/params.ts';
import type { Actions, PageServerLoad } from './$types';

/** The invoice the address points to, or the "not found" page. */
function invoiceFrom(param: string): Invoice {
	const id = parseId(param);
	return (id !== null && getInvoice(getDb(), id)) || error(404);
}

export const load: PageServerLoad = ({ params, locals }) => {
	const invoice = invoiceFrom(params.id);
	// An invoice that has a credit note cannot be changed any more: back to the invoice.
	if (invoice.creditedBy) redirect(303, `/invoices/${invoice.id}`);
	return {
		id: invoice.id,
		number: invoice.number,
		isCreditNote: invoice.creditFor !== null,
		context: invoiceFormContext(getDb(), todayInTheNetherlands(), invoice),
		values: toInvoiceForm(invoice, texts(locals.language).locale)
	};
};

export const actions: Actions = {
	default: async ({ params, request, locals }) => {
		// A credit note that was made while the form was open is reported, not passed over:
		// what was typed stays on the screen.
		const invoice = invoiceFrom(params.id);
		const saved = await saveInvoiceForm(
			getDb(),
			await request.formData(),
			texts(locals.language),
			invoice
		);
		if (!saved.ok) return fail(400, { values: saved.values, errors: saved.errors });
		redirect(303, `/invoices/${invoice.id}${invoice.status === 'issued' ? '?done=changed' : ''}`);
	}
};
