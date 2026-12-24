import { error, redirect } from '@sveltejs/kit';
import { mergeClientDetails, type Client } from '#lib/client.ts';
import { countMoved, getClient, listClients, mergeClients } from '#lib/server/clients.ts';
import { getDb } from '#lib/server/db.ts';
import { parseId } from '#lib/server/params.ts';
import type { Actions, PageServerLoad } from './$types';

/** The contact the address points to, or the "not found" page. */
function contactFrom(param: string | null): Client {
	const id = parseId(param);
	return (id !== null && getClient(getDb(), id)) || error(404);
}

export const load: PageServerLoad = ({ params }) => {
	const contact = contactFrom(params.id);
	const db = getDb();
	return {
		id: contact.id,
		name: contact.name,
		others: listClients(db)
			.filter((one) => one.id !== contact.id)
			.map((one) => ({
				id: one.id,
				name: one.name,
				city: one.city,
				moved: countMoved(db, one),
				dropped: mergeClientDetails(contact, one).dropped
			}))
	};
};

export const actions: Actions = {
	default: async ({ params, request }) => {
		const contact = contactFrom(params.id);
		const asked = (await request.formData()).get('with');
		const other = contactFrom(typeof asked === 'string' ? asked : null);
		if (!mergeClients(getDb(), contact.id, other.id)) error(404);
		redirect(303, `/contacts/${contact.id}`);
	}
};
