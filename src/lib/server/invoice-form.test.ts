import { describe, expect, it } from 'vitest';
import type { ClientDetails } from '../client.ts';
import type { Company } from '../company.ts';
import { addDays } from '../dates.ts';
import type { DraftInput } from '../invoice.ts';
import { createClient, updateClient } from './clients.ts';
import { saveCompany } from './company.ts';
import { openDatabase } from './db.ts';
import { invoiceFormContext } from './invoice-form.ts';
import { createDraft, getInvoice, issueInvoice, updateInvoice } from './invoices.ts';

const company: Company = {
	name: 'Voorbeeld Advies',
	address: 'Dorpsstraat 12',
	postcode: '1234 AB',
	city: 'Voorbeeldstad',
	kvk: '12345678',
	vatScheme: 'standard',
	vatPeriod: 'quarter',
	vatId: 'NL001234567B01',
	iban: 'NL91ABNA0417164300',
	accountHolder: 'V. Voorbeeld',
	email: 'info@voorbeeld.nl',
	phone: '06 12345678',
	paymentTermDays: 14
};
const client: ClientDetails = {
	name: 'Bakkerij Jansen',
	contact: 'Jan',
	address: 'Molenweg 3',
	postcode: '5678 CD',
	city: 'Broodstad',
	email: '',
	kvk: '',
	vatId: '',
	paymentTermDays: null
};

describe('what the invoice form says about a client', () => {
	it('is their address and payment term, or that of the business', () => {
		const db = openDatabase(':memory:');
		saveCompany(db, company);
		createClient(db, client);
		createClient(db, { ...client, name: 'Café Noord', contact: '', paymentTermDays: 30 });
		expect(invoiceFormContext(db, '2026-03-01').clients).toEqual([
			{
				id: 1,
				name: 'Bakkerij Jansen',
				address: ['Jan', 'Molenweg 3', '5678 CD Broodstad'],
				termDays: 14
			},
			{ id: 2, name: 'Café Noord', address: ['Molenweg 3', '5678 CD Broodstad'], termDays: 30 }
		]);
	});

	it('leaves out what is not known yet', () => {
		const db = openDatabase(':memory:');
		saveCompany(db, company);
		createClient(db, { ...client, contact: '', address: '', postcode: '', city: '' });
		expect(invoiceFormContext(db, '2026-03-01').clients[0]!.address).toEqual([]);
	});

	it('is what an issued invoice says after saving, also when the client changed since', () => {
		const db = openDatabase(':memory:');
		saveCompany(db, company);
		const clientId = createClient(db, client);
		const input: DraftInput = {
			clientId,
			invoiceDate: '2026-03-01',
			deliveryDate: '2026-03-01',
			reference: '',
			note: '',
			lines: [{ description: 'Advies', quantity: 100, unitPrice: 8500, vat: 'high' }]
		};
		const id = createDraft(db, input);
		expect(issueInvoice(db, id)).toMatchObject({ ok: true });
		updateClient(db, clientId, { ...client, address: 'Havenkade 8', paymentTermDays: 30 });

		const before = getInvoice(db, id)!;
		expect(before.buyer.address).toBe('Molenweg 3');
		const shown = invoiceFormContext(db, '2026-03-02', before).clients[0]!;
		expect(updateInvoice(db, id, input)).toEqual({ ok: true });
		const after = getInvoice(db, id)!;
		expect(shown.address).toContain(after.buyer.address);
		expect(addDays(after.invoiceDate, shown.termDays)).toBe(after.dueDate);
	});
});
