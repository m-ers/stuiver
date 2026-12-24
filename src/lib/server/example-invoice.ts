import type Database from 'better-sqlite3';
import { addDays, todayInTheNetherlands, yearOf } from '../dates.ts';
import type { Texts } from '../i18n/index.ts';
import { invoiceDocument, type InvoiceDocument } from '../invoice-document.ts';
import { fitVat, totalsOf, type Invoice, type LineItem } from '../invoice.ts';
import { hasRules } from '../tax/rules/index.ts';
import { getCompany, vatSchemeOn } from './company.ts';

/**
 * A made-up invoice with the details of the business, to show how a logo looks on it. The
 * client and the lines say that they are examples, and so does the mark across the page.
 */
export function exampleInvoice(db: Database.Database, t: Texts): InvoiceDocument {
	const e = t.logo.example;
	const today = todayInTheNetherlands();
	// The amounts need the VAT rates of a year Stuiver knows.
	const date = hasRules(yearOf(today)) ? today : '2026-01-15';
	const company = getCompany(db);
	const vatScheme = vatSchemeOn(db, date);
	const lines: LineItem[] = [
		{ description: e.lines[0], quantity: 800, unitPrice: 6500, vat: fitVat('high', vatScheme) },
		{ description: e.lines[1], quantity: 100, unitPrice: 4500, vat: fitVat('high', vatScheme) }
	];
	const invoice: Invoice = {
		id: 0,
		status: 'draft',
		number: null,
		revision: 0,
		clientId: 0,
		invoiceDate: date,
		deliveryDate: date,
		dueDate: addDays(date, company.paymentTermDays),
		reference: '',
		note: '',
		payments: [],
		creditFor: null,
		creditedBy: null,
		seller: { ...company, name: company.name || e.business, vatScheme },
		buyer: {
			name: e.client,
			contact: '',
			address: e.address,
			postcode: e.postcode,
			city: e.city,
			email: '',
			kvk: '',
			vatId: '',
			paymentTermDays: null
		},
		lines,
		totals: totalsOf(lines, date)
	};
	const document = invoiceDocument(invoice, t);
	const [number, ...facts] = document.facts;
	return { ...document, number: e.mark, facts: [{ ...number!, value: e.mark }, ...facts] };
}
