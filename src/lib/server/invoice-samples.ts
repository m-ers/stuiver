import type Database from 'better-sqlite3';
import type { ClientDetails } from '../client.ts';
import type { Company } from '../company.ts';
import type { Invoice, LineItem } from '../invoice.ts';
import { createClient } from './clients.ts';
import { saveCompany } from './company.ts';
import { openDatabase } from './db.ts';
import { createCreditDraft, createDraft, getInvoice, issueInvoice } from './invoices.ts';

/**
 * A made-up business with a made-up client, for tests and for looking at the PDF while
 * working on it. Nothing here is used by the app itself.
 */
export const sampleCompany: Company = {
	name: 'Jansen Ontwerp',
	address: 'Kerkstraat 12',
	postcode: '3511 AB',
	city: 'Utrecht',
	kvk: '12345678',
	vatScheme: 'standard',
	vatPeriod: 'quarter',
	vatId: 'NL001234567B01',
	iban: 'NL91ABNA0417164300',
	accountHolder: 'S. Jansen',
	email: 'sam@jansenontwerp.example',
	phone: '030 123 45 67',
	paymentTermDays: 14
};

export const sampleClient: ClientDetails = {
	name: 'Bakkerij De Korenbloem B.V.',
	contact: 'Fatima El Amrani',
	address: 'Molenweg 4',
	postcode: '3811 CD',
	city: 'Amersfoort',
	email: 'administratie@korenbloem.example',
	kvk: '87654321',
	vatId: 'NL009876543B01',
	paymentTermDays: null
};

/**
 * Three lines, worked out by hand:
 *   1 × € 1.250,00            = € 1.250,00  (21%)
 *   7,5 × € 85,00             = €   637,50  (21%)
 *   2 × € 19,99               = €    39,98  (9%)
 *   subtotal                    € 1.927,48
 *   21% of € 1.887,50 = € 396,375 → € 396,38
 *   9% of € 39,98 = € 3,5982     → €   3,60
 *   total                       € 2.327,46
 */
export const sampleLines: LineItem[] = [
	{ description: 'Ontwerp huisstijl', quantity: 100, unitPrice: 125_000, vat: 'high' },
	{ description: 'Uren website, januari', quantity: 750, unitPrice: 8500, vat: 'high' },
	{ description: 'Vakboek typografie', quantity: 200, unitPrice: 1999, vat: 'low' }
];

export type Sample = {
	db: Database.Database;
	clientId: number;
	/** Saves a draft dated 4 January 2027 and gives its id. */
	draft: (lines?: LineItem[], changes?: { reference?: string; note?: string }) => number;
	/** Saves a draft, issues it and gives the invoice. */
	issued: (lines?: LineItem[], changes?: { reference?: string; note?: string }) => Invoice;
	/** Starts the credit note for an invoice and issues it. */
	creditNote: (invoiceId: number) => Invoice;
	invoice: (id: number) => Invoice;
};

export function sample(
	company: Partial<Company> = {},
	client: Partial<ClientDetails> = {}
): Sample {
	const db = openDatabase(':memory:');
	saveCompany(db, { ...sampleCompany, ...company });
	const clientId = createClient(db, { ...sampleClient, ...client });
	const moment = new Date('2027-01-04T09:30:00Z');
	const invoice = (id: number) => getInvoice(db, id)!;
	const draft: Sample['draft'] = (lines = sampleLines, changes = {}) =>
		createDraft(db, {
			clientId,
			invoiceDate: '2027-01-04',
			deliveryDate: '2026-12-31',
			reference: '',
			note: '',
			lines,
			...changes
		});
	const issue = (id: number) => {
		const result = issueInvoice(db, id, { now: moment });
		if (!result.ok) throw new Error(`Could not issue the sample: ${JSON.stringify(result)}`);
		return invoice(id);
	};
	return {
		db,
		clientId,
		draft,
		issued: (lines, changes) => issue(draft(lines, changes)),
		creditNote: (invoiceId) => {
			const result = createCreditDraft(db, invoiceId, '2027-01-11');
			if (!result.ok) throw new Error(`Could not start the credit note: ${result.reason}`);
			return issue(result.id);
		},
		invoice
	};
}
