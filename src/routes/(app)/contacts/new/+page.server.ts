import { fail, redirect } from '@sveltejs/kit';
import { emptyClientForm, readClientForm } from '#lib/client.ts';
import { texts } from '#lib/i18n/index.ts';
import { createClient } from '#lib/server/clients.ts';
import { getCompany } from '#lib/server/company.ts';
import { getDb } from '#lib/server/db.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
	values: emptyClientForm,
	defaultPaymentTermDays: getCompany(getDb()).paymentTermDays
});

export const actions: Actions = {
	default: async ({ request, locals, url }) => {
		const { values, errors, client } = readClientForm(
			await request.formData(),
			texts(locals.language)
		);
		if (!client) return fail(400, { values, errors });
		const id = createClient(getDb(), client);
		// Someone who came here while making an invoice goes on with that invoice.
		const forInvoice = url.searchParams.get('for') === 'invoice';
		redirect(303, forInvoice ? `/invoices/new?client=${id}` : `/contacts/${id}`);
	}
};
