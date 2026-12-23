import { todayInTheNetherlands } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { arrangeInvoices, readListQuery, yearsOf } from '#lib/invoice-list.ts';
import { parseInvoiceNumber } from '#lib/invoice-number.ts';
import { outstandingOf } from '#lib/invoice.ts';
import { getDb } from '#lib/server/db.ts';
import { listInvoices } from '#lib/server/invoices.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url, locals }) => {
	const today = todayInTheNetherlands();
	const query = readListQuery(url.searchParams);
	const all = listInvoices(getDb());

	// What was just removed, to say so: an invoice number, or "draft".
	const removed = url.searchParams.get('removed');

	return {
		removed: removed === 'draft' || (removed && parseInvoiceNumber(removed)) ? removed : null,
		invoices: arrangeInvoices(all, query, today, texts(locals.language).locale),
		query,
		years: yearsOf(all),
		today,
		total: all.length,
		...outstandingOf(all, today)
	};
};
