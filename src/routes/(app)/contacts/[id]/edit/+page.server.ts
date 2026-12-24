import { error, fail, redirect } from '@sveltejs/kit';
import { readClientForm, toClientForm, type Client } from '#lib/client.ts';
import { texts } from '#lib/i18n/index.ts';
import { getClient, updateClient } from '#lib/server/clients.ts';
import { getCompany } from '#lib/server/company.ts';
import { getDb } from '#lib/server/db.ts';
import { parseId, returnPath } from '#lib/server/params.ts';
import type { Actions, PageServerLoad } from './$types';

/** The client the address points to, or the "not found" page. */
function clientFrom(param: string): Client {
	const id = parseId(param);
	return (id !== null && getClient(getDb(), id)) || error(404);
}

export const load: PageServerLoad = ({ params }) => {
	const client = clientFrom(params.id);
	return {
		id: client.id,
		name: client.name,
		values: toClientForm(client),
		defaultPaymentTermDays: getCompany(getDb()).paymentTermDays
	};
};

export const actions: Actions = {
	default: async ({ params, request, locals, url }) => {
		const { id } = clientFrom(params.id);
		const { values, errors, client } = readClientForm(
			await request.formData(),
			texts(locals.language)
		);
		if (!client) return fail(400, { values, errors });
		if (!updateClient(getDb(), id, client)) error(404);
		redirect(303, returnPath(url) ?? `/contacts/${id}`);
	}
};
