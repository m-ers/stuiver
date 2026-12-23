import { todayInTheNetherlands } from '#lib/dates.ts';
import { invoiceState, outstandingOf, type InvoiceState } from '#lib/invoice.ts';
import { parseInvoiceNumber } from '#lib/invoice-number.ts';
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

	// What was just removed, to say so: an invoice number, or "draft".
	const removed = url.searchParams.get('removed');

	return {
		removed: removed === 'draft' || (removed && parseInvoiceNumber(removed)) ? removed : null,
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
