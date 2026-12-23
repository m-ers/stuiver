import type { Texts } from './i18n/index.ts';
import {
	checkDays,
	checkEmail,
	checkKvk,
	checkPostcode,
	checkVatId,
	type Checked
} from './validation.ts';

/** Someone you send invoices to. Empty text means "not filled in". */
export type ClientDetails = {
	name: string;
	/** The person the invoice is for the attention of. */
	contact: string;
	address: string;
	postcode: string;
	city: string;
	email: string;
	kvk: string;
	vatId: string;
	/** Null: the payment term of your own business applies. */
	paymentTermDays: number | null;
};

export type Client = ClientDetails & { id: number };

export type ClientField = keyof ClientDetails;
export type ClientFormValues = Record<ClientField, string>;
export type ClientFormErrors = Partial<Record<ClientField, string>>;

export const emptyClientForm: ClientFormValues = {
	name: '',
	contact: '',
	address: '',
	postcode: '',
	city: '',
	email: '',
	kvk: '',
	vatId: '',
	paymentTermDays: ''
};

export function toClientForm(client: ClientDetails): ClientFormValues {
	return {
		...client,
		paymentTermDays: client.paymentTermDays === null ? '' : String(client.paymentTermDays)
	};
}

const MAX_TEXT_LENGTH = 200;

/**
 * Reads the client form. Only the name is required to save; the address is asked for
 * when an invoice for this client is issued.
 */
export function readClientForm(
	form: FormData,
	t: Texts
): { values: ClientFormValues; errors: ClientFormErrors; client?: ClientDetails } {
	const text = (field: ClientField) => {
		const raw = form.get(field);
		return typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
	};
	const values: ClientFormValues = {
		name: text('name'),
		contact: text('contact'),
		address: text('address'),
		postcode: text('postcode'),
		city: text('city'),
		email: text('email'),
		kvk: text('kvk'),
		vatId: text('vatId'),
		paymentTermDays: text('paymentTermDays')
	};
	const errors: ClientFormErrors = {};

	if (values.name === '') errors.name = t.clients.nameMissing;
	for (const field of ['name', 'contact', 'address', 'city', 'email'] as const) {
		if (values[field].length > MAX_TEXT_LENGTH) errors[field] = t.invalid.tooLong(MAX_TEXT_LENGTH);
	}
	const checks: [ClientField, Checked][] = [
		['postcode', checkPostcode(values.postcode, t)],
		['kvk', checkKvk(values.kvk, t)],
		['vatId', checkVatId(values.vatId, t)],
		['email', checkEmail(values.email, t)]
	];
	if (values.paymentTermDays !== '') {
		checks.push(['paymentTermDays', checkDays(values.paymentTermDays, 0, 90, t)]);
	}
	for (const [field, result] of checks) {
		if (result.ok) values[field] = result.value;
		else errors[field] = result.error;
	}

	if (Object.keys(errors).length > 0) return { values, errors };
	return {
		values,
		errors,
		client: {
			...values,
			paymentTermDays: values.paymentTermDays === '' ? null : Number(values.paymentTermDays)
		}
	};
}

/** The details of a client an invoice cannot do without. */
export type ClientInvoiceDetail = 'address' | 'postcode' | 'city';

/**
 * Lists what is still missing before an invoice for this client can be issued:
 * "uw volledige adres en dat van uw afnemer".
 * Source: Belastingdienst, "Aan welke eisen moeten facturen voldoen voor uw
 * btw-administratie?" (read 23 December 2026).
 */
export function missingForInvoice(client: ClientDetails): ClientInvoiceDetail[] {
	return (['address', 'postcode', 'city'] as const).filter((field) => client[field] === '');
}
