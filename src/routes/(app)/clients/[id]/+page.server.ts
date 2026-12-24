import { error, fail, redirect } from '@sveltejs/kit';
import type { Client } from '#lib/client.ts';
import { todayInTheNetherlands, yearOf } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { owingByClient, revenueByClient, usualDaysToPay } from '#lib/server/client-figures.ts';
import { deleteClient, getClient } from '#lib/server/clients.ts';
import { getDb } from '#lib/server/db.ts';
import { parseId } from '#lib/server/params.ts';
import { listInvoices } from '#lib/server/invoices.ts';
import type { Actions, PageServerLoad } from './$types';

/** The client the address points to, or the "not found" page. */
function clientFrom(param: string): Client {
	const id = parseId(param);
	return (id !== null && getClient(getDb(), id)) || error(404);
}

export const load: PageServerLoad = ({ params }) => {
	const client = clientFrom(params.id);
	const db = getDb();
	const today = todayInTheNetherlands();
	const invoices = listInvoices(db, { clientId: client.id });
	return {
		client,
		invoices,
		today,
		year: yearOf(today),
		revenue: revenueByClient(db, yearOf(today)).get(client.id) ?? 0,
		owing: owingByClient(invoices, today).get(client.id) ?? { open: 0, late: 0 },
		daysToPay: usualDaysToPay(db, client.id)
	};
};

export const actions: Actions = {
	delete: ({ params, locals }) => {
		const client = clientFrom(params.id);
		if (deleteClient(getDb(), client.id) === 'has-invoices') {
			return fail(400, { error: texts(locals.language).clients.hasInvoices });
		}
		redirect(303, '/clients');
	}
};
