import { todayInTheNetherlands } from '#lib/dates.ts';
import { invoiceState, outstandingOf, type InvoiceState } from '#lib/invoice.ts';
import { getDb } from '#lib/server/db.ts';
import { listInvoices } from '#lib/server/invoices.ts';
import type { PageServerLoad } from './$types';

type Show = 'all' | 'draft' | 'open' | 'paid';

/** The states each filter lets through. */
const STATES: Record<Exclude<Show, 'all'>, readonly InvoiceState[]> = {
	draft: ['draft'],
	open: ['open', 'late'],
	paid: ['paid']
};

function readShow(value: string | null): Show {
	return value === 'draft' || value === 'open' || value === 'paid' ? value : 'all';
}

export const load: PageServerLoad = ({ url }) => {
	const today = todayInTheNetherlands();
	const show = readShow(url.searchParams.get('show'));
	const all = listInvoices(getDb());

	return {
		invoices:
			show === 'all'
				? all
				: all.filter((invoice) => STATES[show].includes(invoiceState(invoice, today))),
		today,
		show,
		total: all.length,
		...outstandingOf(all, today)
	};
};
