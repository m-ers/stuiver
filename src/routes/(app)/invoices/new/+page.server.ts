import { fail, redirect } from '@sveltejs/kit';
import { todayInTheNetherlands } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { getDb } from '#lib/server/db.ts';
import { invoiceFormContext, newInvoiceForm, saveInvoiceForm } from '#lib/server/invoice-form.ts';
import { parseId } from '#lib/server/params.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	const db = getDb();
	const today = todayInTheNetherlands();
	const context = invoiceFormContext(db, today);
	// The client screen and the "new client" screen pass on who the invoice is for.
	const asked = parseId(url.searchParams.get('client'));
	const client = context.clients.find(({ id }) => id === asked);
	return {
		context,
		values: newInvoiceForm(context.allowedVat, client?.id ?? null, today),
		backHref: client ? `/clients/${client.id}` : '/invoices'
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const saved = await saveInvoiceForm(getDb(), await request.formData(), texts(locals.language));
		if (!saved.ok) return fail(400, { values: saved.values, errors: saved.errors });
		redirect(303, `/invoices/${saved.id}`);
	}
};
