import { owedTo } from '#lib/cost.ts';
import { readContactListQuery } from '#lib/contact-list.ts';
import { todayInTheNetherlands } from '#lib/dates.ts';
import { outstandingOf } from '#lib/invoice.ts';
import { costsByContact, owingByClient } from '#lib/server/client-figures.ts';
import { listClients } from '#lib/server/clients.ts';
import { listCosts } from '#lib/server/costs.ts';
import { getDb } from '#lib/server/db.ts';
import { listInvoices } from '#lib/server/invoices.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	const db = getDb();
	const today = todayInTheNetherlands();
	const invoices = listInvoices(db);
	const costs = listCosts(db);
	const toReceive = owingByClient(invoices, today);
	const toPay = costsByContact(costs);
	return {
		query: readContactListQuery(url.searchParams),
		receivable: outstandingOf(invoices, today),
		payable: owedTo(costs, today),
		contacts: listClients(db).map(({ id, name, contact, city, email }) => {
			const receive = toReceive.get(id) ?? { open: 0, late: 0 };
			const pay = owedTo(toPay.get(id) ?? [], today);
			return {
				id,
				name,
				contact,
				city,
				email,
				receive: receive.open,
				receiveLate: receive.late,
				pay: pay.owed,
				payLate: pay.late
			};
		})
	};
};
