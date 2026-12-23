import type Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import type { ClientDetails } from '../client.ts';
import {
	countInvoicesOf,
	createClient,
	deleteClient,
	getClient,
	listClients,
	updateClient
} from './clients.ts';
import { openDatabase } from './db.ts';
import { createDraft } from './invoices.ts';

const memory = () => openDatabase(':memory:');

const bakery: ClientDetails = {
	name: 'Bakkerij Voorbeeld',
	contact: 'Robin Voorbeeld',
	address: 'Kerkstraat 1',
	postcode: '1234 AB',
	city: 'Voorbeeldstad',
	email: 'info@bakkerij.nl',
	kvk: '12345678',
	vatId: 'NL001234567B01',
	paymentTermDays: 14
};

const draftFor = (db: Database.Database, clientId: number) =>
	createDraft(db, {
		clientId,
		invoiceDate: '2027-01-15',
		deliveryDate: '2027-01-15',
		reference: '',
		note: '',
		lines: [{ description: 'Advies', quantity: 100, unitPrice: 8500, vat: 'high' }]
	});

describe('clients', () => {
	it('come back exactly as saved', () => {
		const db = memory();
		const id = createClient(db, bakery);
		expect(getClient(db, id)).toEqual({ ...bakery, id });
		const other = createClient(db, { ...bakery, paymentTermDays: null });
		expect(getClient(db, other)).toEqual({ ...bakery, id: other, paymentTermDays: null });
	});

	it('are not found when they do not exist', () => {
		expect(getClient(memory(), 1)).toBeUndefined();
	});

	it('are listed by name, whatever the capitals', () => {
		const db = memory();
		expect(listClients(db)).toEqual([]);
		for (const name of ['Zeilmakerij', 'bloemist', 'Advocaat', 'Bakker']) {
			createClient(db, { ...bakery, name });
		}
		expect(listClients(db).map((client) => client.name)).toEqual([
			'Advocaat',
			'Bakker',
			'bloemist',
			'Zeilmakerij'
		]);
	});

	it('can be changed, without touching another client', () => {
		const db = memory();
		const id = createClient(db, bakery);
		const other = createClient(db, bakery);
		const changed = { ...bakery, name: 'Banketbakkerij', city: '', paymentTermDays: null };
		expect(updateClient(db, id, changed)).toBe(true);
		expect(getClient(db, id)).toEqual({ ...changed, id });
		expect(getClient(db, other)).toEqual({ ...bakery, id: other });
		expect(updateClient(db, 999, changed)).toBe(false);
	});

	it('can be deleted while they have no invoices', () => {
		const db = memory();
		const id = createClient(db, bakery);
		const other = createClient(db, bakery);
		draftFor(db, other);
		expect(deleteClient(db, id)).toBe('deleted');
		expect(listClients(db).map((client) => client.id)).toEqual([other]);
	});

	it('stay when they have an invoice, even a draft', () => {
		const db = memory();
		const id = createClient(db, bakery);
		draftFor(db, id);
		expect(deleteClient(db, id)).toBe('has-invoices');
		expect(getClient(db, id)).toEqual({ ...bakery, id });
	});
});

describe('countInvoicesOf', () => {
	it('counts the invoices of one client', () => {
		const db = memory();
		const id = createClient(db, bakery);
		const other = createClient(db, bakery);
		expect(countInvoicesOf(db, id)).toBe(0);
		draftFor(db, id);
		draftFor(db, id);
		draftFor(db, other);
		expect(countInvoicesOf(db, id)).toBe(2);
		expect(countInvoicesOf(db, other)).toBe(1);
	});
});
