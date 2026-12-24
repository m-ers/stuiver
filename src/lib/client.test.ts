import { describe, expect, it } from 'vitest';
import {
	emptyClientForm,
	missingForInvoice,
	readClientForm,
	searchClients,
	telHref,
	toClientForm,
	type ClientDetails,
	type ClientField
} from './client.ts';
import { nl } from './i18n/nl.ts';

function form(fields: Record<string, string>): FormData {
	const data = new FormData();
	for (const [key, value] of Object.entries(fields)) data.set(key, value);
	return data;
}

const complete = {
	name: '  Bakkerij   Voorbeeld ',
	contact: 'Robin Voorbeeld',
	address: 'Kerkstraat 1',
	postcode: '1234ab',
	city: 'Voorbeeldstad',
	email: ' info@bakkerij.nl ',
	phone: ' 030 - 123 45 67 ',
	kvk: '1234 5678',
	vatId: 'nl001234567b01',
	paymentTermDays: '30'
};

const tidied: ClientDetails = {
	name: 'Bakkerij Voorbeeld',
	contact: 'Robin Voorbeeld',
	address: 'Kerkstraat 1',
	postcode: '1234 AB',
	city: 'Voorbeeldstad',
	email: 'info@bakkerij.nl',
	phone: '030 - 123 45 67',
	kvk: '12345678',
	vatId: 'NL001234567B01',
	paymentTermDays: 30
};

describe('readClientForm', () => {
	it('tidies a complete form', () => {
		const result = readClientForm(form(complete), nl);
		expect(result.errors).toEqual({});
		expect(result.client).toEqual(tidied);
		expect(result.values).toEqual({ ...tidied, paymentTermDays: '30' });
	});

	it('saves with only a name: the rest may follow later', () => {
		const result = readClientForm(form({ name: 'Bakkerij Voorbeeld' }), nl);
		expect(result.errors).toEqual({});
		expect(result.client).toEqual({
			...emptyClientForm,
			phone: undefined,
			name: 'Bakkerij Voorbeeld',
			paymentTermDays: null
		});
	});

	it('requires the name and keeps what was typed', () => {
		const result = readClientForm(form({ ...complete, name: '  ' }), nl);
		expect(result.client).toBeUndefined();
		expect(result.errors).toEqual({ name: 'Vul een naam in.' });
		expect(result.values.city).toBe('Voorbeeldstad');
	});

	const tooLong = 'Gebruik maximaal 200 tekens.';
	it.each<[ClientField, string, string]>([
		['name', 'a'.repeat(201), tooLong],
		['contact', 'a'.repeat(201), tooLong],
		['address', 'a'.repeat(201), tooLong],
		['city', 'a'.repeat(201), tooLong],
		['postcode', '123 AB', 'Ongeldige postcode. Gebruik het formaat 1234 AB.'],
		['email', 'info@bakkerij', 'Ongeldig e-mailadres.'],
		['kvk', '1234567', 'Een KvK-nummer bestaat uit 8 cijfers.'],
		['vatId', 'NL123', 'Ongeldig btw-identificatienummer. Gebruik het formaat NL001234567B01.'],
		['paymentTermDays', '91', 'Vul een aantal dagen in van 0 tot en met 90.'],
		['paymentTermDays', 'dertig', 'Vul een aantal dagen in van 0 tot en met 90.']
	])('refuses an invalid %s (%s)', (field, value, message) => {
		const result = readClientForm(form({ ...complete, [field]: value }), nl);
		expect(result.client).toBeUndefined();
		expect(result.errors).toEqual({ [field]: message });
		expect(result.values[field]).toBe(value);
	});

	it.each([
		['', null],
		['0', 0],
		['30', 30],
		['90', 90]
	])('reads the payment term "%s" as %s', (typed, days) => {
		const result = readClientForm(form({ ...complete, paymentTermDays: typed }), nl);
		expect(result.client?.paymentTermDays).toBe(days);
	});
});

describe('toClientForm', () => {
	it('shows the payment term as text, and nothing when there is none', () => {
		expect(toClientForm(tidied)).toEqual({ ...tidied, paymentTermDays: '30' });
		expect(toClientForm({ ...tidied, paymentTermDays: 0 }).paymentTermDays).toBe('0');
		expect(toClientForm({ ...tidied, paymentTermDays: null }).paymentTermDays).toBe('');
	});
});

describe('missingForInvoice', () => {
	it('lists the parts of the address that are not filled in', () => {
		expect(missingForInvoice(tidied)).toEqual([]);
		expect(missingForInvoice({ ...tidied, postcode: '' })).toEqual(['postcode']);
		expect(missingForInvoice({ ...tidied, address: '', postcode: '', city: '' })).toEqual([
			'address',
			'postcode',
			'city'
		]);
	});

	it('does not ask for the other details', () => {
		const bare = {
			...tidied,
			contact: '',
			email: '',
			phone: undefined,
			kvk: '',
			vatId: '',
			paymentTermDays: null
		};
		expect(missingForInvoice(bare)).toEqual([]);
	});
});

describe('searching clients', () => {
	const clients = [
		{ name: 'Bakkerij Voorbeeld', contact: 'Zoë', city: 'Amersfoort', email: 'z@bakker.nl' },
		{ name: 'Garage Jansen', contact: '', city: 'Utrecht', email: '' }
	];

	it('looks in name, contact, place and email, without minding capitals or accents', () => {
		const names = (q: string) => searchClients(clients, q).map((one) => one.name);
		expect(names('')).toHaveLength(2);
		expect(names('zoe amers')).toEqual(['Bakkerij Voorbeeld']);
		expect(names('UTRECHT')).toEqual(['Garage Jansen']);
		expect(names('bakker.nl')).toEqual(['Bakkerij Voorbeeld']);
		expect(names('garage amersfoort')).toEqual([]);
	});

	it('makes a number that can be called', () => {
		expect(telHref('030 - 123 45 67')).toBe('tel:0301234567');
		expect(telHref('+31 (0)6 12345678')).toBe('tel:+31612345678');
	});
});
