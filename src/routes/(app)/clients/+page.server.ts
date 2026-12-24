import { todayInTheNetherlands, yearOf } from '#lib/dates.ts';
import { owingByClient, revenueByClient } from '#lib/server/client-figures.ts';
import { listClients } from '#lib/server/clients.ts';
import { getDb } from '#lib/server/db.ts';
import { listInvoices } from '#lib/server/invoices.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	const db = getDb();
	const today = todayInTheNetherlands();
	const revenue = revenueByClient(db, yearOf(today));
	const owing = owingByClient(listInvoices(db), today);
	return {
		q: (url.searchParams.get('q') ?? '').trim().slice(0, 100),
		year: yearOf(today),
		clients: listClients(db).map(({ id, name, contact, city, email }) => ({
			id,
			name,
			contact,
			city,
			email,
			revenue: revenue.get(id) ?? 0,
			...(owing.get(id) ?? { open: 0, late: 0 })
		}))
	};
};
