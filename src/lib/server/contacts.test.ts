import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { mergeClientDetails, type ClientDetails } from '../client.ts';
import { emptyCostForm, readCostForm, supplierKept, type CostDetails } from '../cost.ts';
import { nl } from '../i18n/nl.ts';
import { nameKey } from '../plain-text.ts';
import { costsByContact, costsOfYear } from './client-figures.ts';
import { completeDraft, draftsOf, getDraft, listDrafts, saveDraft } from './cost-drafts.ts';
import { createCost, deleteCost, listCosts, listSuppliers, updateCost } from './costs.ts';
import {
	createClient,
	deleteClient,
	getClient,
	listClients,
	mergeClients,
	updateClient
} from './clients.ts';
import { openDatabase } from './db.ts';
import { createDraft, listInvoices } from './invoices.ts';

const blank: ClientDetails = {
	name: '',
	contact: '',
	address: '',
	postcode: '',
	city: '',
	email: '',
	kvk: '',
	vatId: '',
	paymentTermDays: null
};
const named = (name: string, more: Partial<ClientDetails> = {}) => ({ ...blank, name, ...more });

const cost = (supplier: string, more: Partial<CostDetails> = {}): CostDetails => ({
	date: '2026-03-01',
	supplier,
	description: '',
	category: 'office',
	total: 1210,
	vat: 'high',
	vatAmount: 210,
	deductibleVat: 210,
	paidWith: 'business',
	...more
});

const invoiceFor = (db: Database.Database, clientId: number) =>
	createDraft(db, {
		clientId,
		invoiceDate: '2026-03-01',
		deliveryDate: '2026-03-01',
		reference: '',
		note: '',
		lines: [{ description: 'Werk', quantity: 100, unitPrice: 1000, vat: 'high' }]
	});

const names = (db: Database.Database) => listClients(db).map((one) => one.name);

describe('one name, two spellings', () => {
	it('sets capitals, accents and spaces aside', () => {
		expect(nameKey('  Café   De Zón ')).toBe('cafe de zon');
		expect(nameKey('CAFE DE ZON')).toBe('cafe de zon');
		expect(nameKey('Cafe De Zon B.V.')).not.toBe('cafe de zon');
	});
});

describe('the supplier of a cost', () => {
	it('becomes a contact once, and is found again however it is typed', () => {
		const db = openDatabase(':memory:');
		createCost(db, cost('Café Zon'), null);
		createCost(db, cost('cafe zon'), null);
		expect(names(db)).toEqual(['Café Zon']);
		expect(listCosts(db).map((one) => one.supplier)).toEqual(['Café Zon', 'Café Zon']);
	});

	it('moves along when another name is typed, and stays with its own namesake', () => {
		const db = openDatabase(':memory:');
		const first = createClient(db, named('Jansen'));
		const second = createClient(db, named('Jansen'));
		const id = createCost(db, cost('Jansen'), null, second);
		expect(listCosts(db)[0]!.contactId).toBe(second);
		updateCost(db, id, cost('Jansen', { total: 2420 }), 'keep');
		expect(listCosts(db)[0]!.contactId).toBe(second);
		updateCost(db, id, cost('Pieterse'), 'keep');
		expect(names(db)).toEqual(['Jansen', 'Jansen', 'Pieterse']);
		expect(listCosts(db)[0]!.supplier).toBe('Pieterse');
		expect(first).not.toBe(second);
	});

	it('makes no contact for a cost that is not there', () => {
		const db = openDatabase(':memory:');
		expect(updateCost(db, 9, cost('Niemand'), 'keep')).toBe(false);
		expect(names(db)).toEqual([]);
	});

	it('is offered from all contacts, each name once', () => {
		const db = openDatabase(':memory:');
		createClient(db, named('Bakkerij'));
		createClient(db, named('bakkerij'));
		createCost(db, cost('KPN', { category: 'phone' }), null);
		expect(listSuppliers(db)).toEqual([
			{ name: 'KPN', date: '2026-03-01', category: 'phone', vat: 'high' },
			{ name: 'Bakkerij' }
		]);
	});

	it('follows when the contact is renamed, in drafts too, and issued names stay', () => {
		const db = openDatabase(':memory:');
		createCost(db, cost('Oud'), null);
		saveDraft(db, null, { ...emptyCostForm('2026-03-01'), supplier: 'oud' }, 'keep');
		const [contact] = listClients(db);
		updateClient(db, contact!.id, named('Nieuw'));
		expect(listCosts(db)[0]!.supplier).toBe('Nieuw');
		expect(draftsOf(db, contact!.id).map((draft) => draft.values.supplier)).toEqual(['Nieuw']);
		// What was typed is kept.
		expect(db.prepare('SELECT supplier FROM cost').pluck().get()).toBe('Oud');
	});
});

describe('deleting a contact', () => {
	it('is refused with a cost or an invoice', () => {
		const db = openDatabase(':memory:');
		createCost(db, cost('Leverancier'), null);
		const client = createClient(db, named('Klant'));
		invoiceFor(db, client);
		for (const { id } of listClients(db)) expect(deleteClient(db, id)).toBe('in-use');
		expect(deleteClient(db, createClient(db, named('Leeg')))).toBe('deleted');
	});
});

describe('merging two contacts', () => {
	function two() {
		const db = openDatabase(':memory:');
		const keep = createClient(db, named('Bakkerij', { email: 'a@b.nl', city: 'Zeist' }));
		const gone = createClient(
			db,
			named('De Bakker', {
				email: 'c@d.nl',
				address: 'Straat 1',
				postcode: '1234 AB',
				city: 'Utrecht',
				kvk: '12345678'
			})
		);
		invoiceFor(db, gone);
		createCost(db, cost('De Bakker'), null);
		saveDraft(db, null, { ...emptyCostForm('2026-03-01'), supplier: 'De Bakker' }, 'keep');
		return { db, keep, gone };
	}

	it('moves everything and keeps what was filled in', () => {
		const { db, keep, gone } = two();
		expect(mergeClients(db, keep, gone)).toBe(true);
		expect(names(db)).toEqual(['Bakkerij']);
		expect(listInvoices(db).map((one) => one.clientId)).toEqual([keep]);
		expect(listCosts(db).map((one) => [one.contactId, one.supplier])).toEqual([[keep, 'Bakkerij']]);
		expect(draftsOf(db, keep).map((draft) => draft.values.supplier)).toEqual(['Bakkerij']);
		// The full address replaces the lone place; what it had of its own stays.
		expect(getClient(db, keep)).toMatchObject({
			email: 'a@b.nl',
			address: 'Straat 1',
			postcode: '1234 AB',
			city: 'Utrecht',
			kvk: '12345678'
		});
	});

	it('says what does not come along', () => {
		const { db, keep, gone } = two();
		expect(mergeClientDetails(getClient(db, keep)!, getClient(db, gone)!).dropped).toEqual([
			{ field: 'address', value: 'Zeist' },
			{ field: 'email', value: 'c@d.nl' }
		]);
	});

	it('never pieces an address together from two', () => {
		const { details } = mergeClientDetails(
			named('A', { address: 'Eigen 1', postcode: '1111 AA', city: 'Ede' }),
			named('B', { address: 'Ander 2', postcode: '2222 BB', city: 'Epe' })
		);
		expect([details.address, details.postcode, details.city]).toEqual([
			'Eigen 1',
			'1111 AA',
			'Ede'
		]);
	});

	it('is not done by half', () => {
		const { db, keep, gone } = two();
		db.exec(`CREATE TRIGGER stop BEFORE DELETE ON client BEGIN SELECT RAISE(ABORT, 'no'); END`);
		expect(() => mergeClients(db, keep, gone)).toThrow('no');
		expect(listInvoices(db)[0]!.clientId).toBe(gone);
		expect(listCosts(db)[0]!.contactId).toBe(gone);
		expect(draftsOf(db, gone)).toHaveLength(1);
		expect(getClient(db, keep)!.address).toBe('');
	});

	it('does nothing with itself or with one that is not there', () => {
		const { db, keep } = two();
		expect(mergeClients(db, keep, keep)).toBe(false);
		expect(mergeClients(db, keep, 99)).toBe(false);
		expect(names(db)).toHaveLength(2);
	});
});

describe('what the costs of a year came to', () => {
	it('leaves out the VAT that is deducted, and other years', () => {
		const db = openDatabase(':memory:');
		createCost(db, cost('X'), null);
		createCost(db, cost('X', { deductibleVat: 0 }), null);
		createCost(db, cost('X', { date: '2025-12-31' }), null);
		const [own] = [...costsByContact(listCosts(db)).values()];
		expect(costsOfYear(own!, 2026)).toBe(1000 + 1210);
	});
});

const draftOf = (supplier: string) => ({ ...emptyCostForm('2026-03-01'), supplier });

describe('a long name', () => {
	it('is as long for a supplier as for a contact', () => {
		const form = new FormData();
		for (const [name, value] of Object.entries(draftOf('n'.repeat(200)))) form.set(name, value);
		const read = () => readCostForm(form, () => 'standard', nl, '2026-12-01').errors.supplier;
		expect(read()).toBeUndefined();
		form.set('supplier', 'n'.repeat(201));
		expect(read()).toBe(nl.invalid.tooLong(200));
	});
});

describe('a draft', () => {
	it('keeps its contact from being deleted', () => {
		const db = openDatabase(':memory:');
		const id = createClient(db, named('Jansen'));
		saveDraft(db, null, draftOf('Jansen'), 'keep');
		expect(deleteClient(db, id)).toBe('in-use');
	});

	it('stays with its own namesake, also when finished', () => {
		const db = openDatabase(':memory:');
		const first = createClient(db, named('Jansen'));
		const second = createClient(db, named('Jansen'));
		const draft = saveDraft(db, null, draftOf('Jansen'), 'keep', { preferred: second })!;
		expect([draftsOf(db, first).length, draftsOf(db, second).length]).toEqual([0, 1]);
		completeDraft(db, draft, cost('Jansen'), 'keep', true);
		expect(listCosts(db)[0]!.contactId).toBe(second);
	});

	it('moves on merging also when a third contact has the name', () => {
		const db = openDatabase(':memory:');
		const keep = createClient(db, named('Pieterse'));
		const gone = createClient(db, named('Jansen'));
		const third = createClient(db, named('Jansen'));
		saveDraft(db, null, draftOf('Jansen'), 'keep', { preferred: gone });
		expect(mergeClients(db, keep, gone)).toBe(true);
		expect(draftsOf(db, keep).map((one) => one.values.supplier)).toEqual(['Pieterse']);
		expect(draftsOf(db, third)).toEqual([]);
	});

	it('finds the contact that is made for its name later', () => {
		const db = openDatabase(':memory:');
		saveDraft(db, null, draftOf('nieuw'), 'keep');
		expect(listDrafts(db)[0]!.contactId).toBeNull();
		createCost(db, cost('Nieuw'), null);
		expect(listDrafts(db)[0]!.contactId).toBe(listClients(db)[0]!.id);
	});
});

describe('a form that was open while the contact was renamed or merged', () => {
	const sent = (was: string, supplier: string) => {
		const form = new FormData();
		form.set('supplierWas', was);
		form.set('supplier', supplier);
		return supplierKept(form);
	};

	it('knows whether the supplier was touched', () => {
		expect(sent('Oud', ' Oud ')).toBe(true);
		expect(sent('Oud', 'Ander')).toBe(false);
		expect(supplierKept(new FormData())).toBe(false);
	});

	it('leaves a cost with its contact', () => {
		const db = openDatabase(':memory:');
		const id = createCost(db, cost('Oud'), null);
		const keep = createClient(db, named('Nieuw'));
		mergeClients(db, keep, listCosts(db)[0]!.contactId!);
		updateCost(db, id, cost('Oud', { total: 2420 }), 'keep', true);
		expect(names(db)).toEqual(['Nieuw']);
		expect(listCosts(db)[0]).toMatchObject({ contactId: keep, total: 2420 });
	});

	it('leaves a draft with its contact, kept or finished', () => {
		const db = openDatabase(':memory:');
		const id = createClient(db, named('Oud'));
		const draft = saveDraft(db, null, draftOf('Oud'), 'keep')!;
		updateClient(db, id, named('Nieuw'));
		saveDraft(db, draft, draftOf('Oud'), 'keep', { kept: true });
		expect(getDraft(db, draft)).toMatchObject({ contactId: id, values: { supplier: 'Nieuw' } });
		completeDraft(db, draft, cost('Oud'), 'keep', true);
		expect(names(db)).toEqual(['Nieuw']);
		expect(listCosts(db)[0]!.contactId).toBe(id);
	});
});

describe('removing a cost', () => {
	it('removes the contact that was only made for it', () => {
		const db = openDatabase(':memory:');
		const wrong = createCost(db, cost('Bol.cm'), null);
		const first = createCost(db, cost('Bruna'), null);
		createCost(db, cost('Bruna'), null);
		expect(deleteCost(db, wrong)).toBe(true);
		expect(names(db)).toEqual(['Bruna']);
		// Another cost is still with this one.
		deleteCost(db, first);
		expect(names(db)).toEqual(['Bruna']);
	});

	it('leaves a contact that was made by hand or that a draft names', () => {
		const db = openDatabase(':memory:');
		createClient(db, named('Met de hand'));
		deleteCost(db, createCost(db, cost('Met de hand'), null));
		const id = createCost(db, cost('Praxis'), null);
		saveDraft(db, null, draftOf('Praxis'), 'keep');
		deleteCost(db, id);
		expect(names(db)).toEqual(['Met de hand', 'Praxis']);
	});
});

describe('correcting a supplier', () => {
	it('removes the contact that was made for the wrong name', () => {
		const db = openDatabase(':memory:');
		const id = createCost(db, cost('Burna'), null);
		updateCost(db, id, cost('Bruna'), 'keep');
		expect(names(db)).toEqual(['Bruna']);
		const draft = saveDraft(db, null, draftOf('Bruna'), 'keep')!;
		updateCost(db, id, cost('Praxis'), 'keep');
		// The draft still names it.
		expect(names(db)).toEqual(['Bruna', 'Praxis']);
		saveDraft(db, draft, draftOf('Praxis'), 'keep');
		expect(names(db)).toEqual(['Praxis']);
	});

	it('leaves a contact that was made or filled in by hand', () => {
		const db = openDatabase(':memory:');
		createClient(db, named('Met de hand'));
		const id = createCost(db, cost('Met de hand'), null);
		updateCost(db, id, cost('Aangevuld'), 'keep');
		const filled = listCosts(db)[0]!.contactId!;
		updateClient(db, filled, named('Aangevuld'));
		updateCost(db, id, cost('Laatste'), 'keep');
		expect(names(db)).toEqual(['Aangevuld', 'Laatste', 'Met de hand']);
	});
});
