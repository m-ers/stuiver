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
	/** To call them; absent when not filled in. Invoices do not show it. */
	phone?: string;
	kvk: string;
	vatId: string;
	/** Null: the payment term of your own business applies. */
	paymentTermDays: number | null;
};

export type Client = ClientDetails & { id: number };

export type ClientField = keyof ClientDetails;
export type ClientFormValues = Required<Record<ClientField, string>>;
export type ClientFormErrors = Partial<Record<ClientField, string>>;

export const emptyClientForm: ClientFormValues = {
	name: '',
	contact: '',
	address: '',
	postcode: '',
	city: '',
	email: '',
	phone: '',
	kvk: '',
	vatId: '',
	paymentTermDays: ''
};

export function toClientForm(client: ClientDetails): ClientFormValues {
	return {
		...client,
		phone: client.phone ?? '',
		paymentTermDays: client.paymentTermDays === null ? '' : String(client.paymentTermDays)
	};
}

/** The most a name or a line of an address holds; a supplier is the name of a contact. */
export const MAX_TEXT_LENGTH = 200;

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
		phone: text('phone'),
		kvk: text('kvk'),
		vatId: text('vatId'),
		paymentTermDays: text('paymentTermDays')
	};
	const errors: ClientFormErrors = {};

	if (values.name === '') errors.name = t.clients.nameMissing;
	for (const field of ['name', 'contact', 'address', 'city', 'email', 'phone'] as const) {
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
	const { phone, ...details } = values;
	return {
		values,
		errors,
		client: {
			...details,
			...(phone && { phone }),
			paymentTermDays: values.paymentTermDays === '' ? null : Number(values.paymentTermDays)
		}
	};
}

/** The details of a contact that merging can fill in or drop, besides the address. */
const SINGLE = ['contact', 'email', 'phone', 'kvk', 'vatId', 'paymentTermDays'] as const;
export type DroppedDetail = { field: (typeof SINGLE)[number] | 'address'; value: string };

/**
 * The details of two contacts made one: what `keep` has stays, what it lacks comes from
 * `gone`. The address is taken as a whole, never pieced together from two: it comes from
 * `gone` when `keep` has none, or only part of one and `gone` a full one. `dropped` is what
 * was filled in on `gone` and does not come along.
 */
export function mergeClientDetails(
	keep: ClientDetails,
	gone: ClientDetails
): { details: ClientDetails; dropped: DroppedDetail[] } {
	const details: ClientDetails = {
		name: keep.name,
		contact: keep.contact || gone.contact,
		address: keep.address,
		postcode: keep.postcode,
		city: keep.city,
		email: keep.email || gone.email,
		...((keep.phone || gone.phone) && { phone: keep.phone || gone.phone }),
		kvk: keep.kvk || gone.kvk,
		vatId: keep.vatId || gone.vatId,
		paymentTermDays: keep.paymentTermDays ?? gone.paymentTermDays
	};
	const address = (one: ClientDetails) =>
		[one.address, one.postcode, one.city].filter(Boolean).join(', ');
	const fromGone =
		address(keep) === '' ||
		(missingForInvoice(keep).length > 0 && missingForInvoice(gone).length === 0);
	if (fromGone) {
		Object.assign(details, { address: gone.address, postcode: gone.postcode, city: gone.city });
	}
	const dropped: DroppedDetail[] = [];
	const [lost, kept] = fromGone ? [keep, gone] : [gone, keep];
	if (address(lost) !== '' && address(lost) !== address(kept)) {
		dropped.push({ field: 'address', value: address(lost) });
	}
	for (const field of SINGLE) {
		const value = String(gone[field] ?? '');
		if (value !== '' && value !== String(details[field] ?? '')) dropped.push({ field, value });
	}
	return { details, dropped };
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

/** What can be called: the number as typed, without what is only there to read it. */
export const telHref = (phone: string) =>
	// "+31 (0)6 …": the zero between brackets is only dialled inside the country.
	`tel:${(phone.trim().startsWith('+') ? phone.replace('(0)', '') : phone).replace(/[^\d+]/g, '')}`;

/** The clients that have every word of the search in their name, contact, place or address. */
export function searchClients<T extends Pick<ClientDetails, 'name' | 'contact' | 'city' | 'email'>>(
	clients: readonly T[],
	query: string
): T[] {
	const plain = (text: string) =>
		text
			.normalize('NFD')
			.replace(/\p{Diacritic}/gu, '')
			.toLowerCase();
	const words = plain(query).split(/\s+/).filter(Boolean);
	return clients.filter((client) => {
		const text = plain([client.name, client.contact, client.city, client.email].join(' '));
		return words.every((word) => text.includes(word));
	});
}
