import { describe, expect, it } from 'vitest';
import { emptyCompany, missingForInvoices, readCompanyForm } from './company.ts';
import { nl } from './i18n/nl.ts';

function form(fields: Record<string, string>): FormData {
	const data = new FormData();
	for (const [key, value] of Object.entries(fields)) data.set(key, value);
	return data;
}

const complete = {
	name: 'Voorbeeld Advies',
	address: 'Dorpsstraat 12',
	postcode: '1234ab',
	city: 'Voorbeeldstad',
	kvk: '1234 5678',
	vatScheme: 'standard',
	vatPeriod: 'quarter',
	vatId: 'nl001234567b01',
	iban: 'nl91 abna 0417 1643 00',
	accountHolder: 'V. Voorbeeld',
	email: 'info@voorbeeld.nl',
	phone: '06 12345678',
	paymentTermDays: '30'
};

describe('readCompanyForm', () => {
	it('tidies a complete form', () => {
		const result = readCompanyForm(form(complete), nl);
		expect(result.errors).toEqual({});
		expect(result.company).toEqual({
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
			paymentTermDays: 30
		});
	});

	it('saves with only a name: the rest may follow later', () => {
		const result = readCompanyForm(
			form({ name: 'Voorbeeld Advies', vatScheme: 'standard', paymentTermDays: '14' }),
			nl
		);
		expect(result.errors).toEqual({});
		expect(result.company?.name).toBe('Voorbeeld Advies');
		expect(result.company?.kvk).toBe('');
	});

	it('requires the business name', () => {
		const result = readCompanyForm(form({ ...complete, name: '  ' }), nl);
		expect(result.company).toBeUndefined();
		expect(result.errors.name).toBe('Vul een bedrijfsnaam in.');
	});

	it('accepts each VAT scheme and refuses anything else', () => {
		for (const vatScheme of ['standard', 'kor', 'exempt']) {
			expect(readCompanyForm(form({ ...complete, vatScheme }), nl).company?.vatScheme).toBe(
				vatScheme
			);
		}
		for (const vatScheme of ['', 'iets anders']) {
			const result = readCompanyForm(form({ ...complete, vatScheme }), nl);
			expect(result.company).toBeUndefined();
			expect(result.errors.vatScheme).toBe('Kies een btw-regeling.');
		}
	});

	it('reports every wrong field at once and keeps what was typed', () => {
		const result = readCompanyForm(
			form({ ...complete, kvk: '123', iban: 'NL00 ABNA 0000 0000 00', postcode: 'abc' }),
			nl
		);
		expect(result.company).toBeUndefined();
		expect(Object.keys(result.errors).sort()).toEqual(['iban', 'kvk', 'postcode']);
		expect(result.values.kvk).toBe('123');
		expect(result.values.name).toBe('Voorbeeld Advies');
	});
});

describe('missingForInvoices', () => {
	it('lists everything for an empty company', () => {
		expect(missingForInvoices(emptyCompany)).toEqual([
			'name',
			'address',
			'postcode',
			'city',
			'kvk',
			'vatId',
			'iban'
		]);
	});

	it('is empty when the invoice details are complete', () => {
		const { company } = readCompanyForm(form({ ...complete, email: '', phone: '' }), nl);
		expect(missingForInvoices(company!)).toEqual([]);
	});

	it('asks for a VAT identification number only from a business that charges VAT', () => {
		const { company } = readCompanyForm(form({ ...complete, vatId: '' }), nl);
		expect(missingForInvoices(company!)).toEqual(['vatId']);
		expect(missingForInvoices({ ...company!, vatScheme: 'kor' })).toEqual([]);
		expect(missingForInvoices({ ...company!, vatScheme: 'exempt' })).toEqual([]);
	});
});
