import type { Texts } from './i18n/index.ts';
import {
	checkDays,
	checkEmail,
	checkIban,
	checkKvk,
	checkPostcode,
	checkVatId,
	type Checked
} from './validation.ts';

/**
 * How the business stands towards VAT.
 * - standard: charges VAT on invoices and files VAT returns.
 * - kor: takes part in the small-business scheme (kleineondernemersregeling).
 * - exempt: only supplies goods or services that are exempt from VAT, such as
 *   healthcare, education or insurance.
 * With "kor" and "exempt" no VAT appears on invoices and VAT on costs cannot be deducted.
 * Source: Belastingdienst, "Wat moet u doen als u vrijgestelde goederen of diensten levert?"
 * and "Wat betekent meedoen met de kleineondernemersregeling?" (read 23 December 2026).
 */
export const VAT_SCHEMES = ['standard', 'kor', 'exempt'] as const;
export type VatScheme = (typeof VAT_SCHEMES)[number];

/**
 * How often the VAT return is filed. A quarter is the usual period; a month or a year is
 * on request, and a year only for small amounts.
 * Source: Belastingdienst, "Aangiftetijdvak voor de btw: per kwartaal, per maand of per
 * jaar?" (read 23 December 2026, as summarised by a search engine).
 */
export const VAT_PERIODS = ['month', 'quarter', 'year'] as const;
export type VatPeriod = (typeof VAT_PERIODS)[number];

/** The details of your own business, as they will appear on invoices. */
export type Company = {
	name: string;
	address: string;
	postcode: string;
	city: string;
	kvk: string;
	vatScheme: VatScheme;
	vatPeriod: VatPeriod;
	vatId: string;
	iban: string;
	accountHolder: string;
	email: string;
	phone: string;
	paymentTermDays: number;
};

export type CompanyField = keyof Company;

export const emptyCompany: Company = {
	name: '',
	address: '',
	postcode: '',
	city: '',
	kvk: '',
	vatScheme: 'standard',
	vatPeriod: 'quarter',
	vatId: '',
	iban: '',
	accountHolder: '',
	email: '',
	phone: '',
	paymentTermDays: 14
};

const MAX_TEXT_LENGTH = 200;

/** What the form holds while it is being edited: everything is still text. */
export type CompanyFormValues = Record<CompanyField, string>;
export type CompanyFormErrors = Partial<Record<CompanyField, string>>;

export function toFormValues(company: Company): CompanyFormValues {
	return { ...company, paymentTermDays: String(company.paymentTermDays) };
}

const isVatScheme = (value: string): value is VatScheme =>
	(VAT_SCHEMES as readonly string[]).includes(value);

/**
 * Reads the business details form. Only the business name is required to save:
 * the rest may follow later, but whatever is filled in has to be valid.
 */
export function readCompanyForm(
	form: FormData,
	t: Texts
): {
	values: CompanyFormValues;
	errors: CompanyFormErrors;
	company?: Company;
} {
	const text = (field: CompanyField) => {
		const raw = form.get(field);
		return typeof raw === 'string' ? raw.trim() : '';
	};
	const values: CompanyFormValues = {
		name: text('name'),
		address: text('address'),
		postcode: text('postcode'),
		city: text('city'),
		kvk: text('kvk'),
		vatScheme: text('vatScheme'),
		vatPeriod: text('vatPeriod') || 'quarter',
		vatId: text('vatId'),
		iban: text('iban'),
		accountHolder: text('accountHolder'),
		email: text('email'),
		phone: text('phone'),
		paymentTermDays: text('paymentTermDays')
	};
	const errors: CompanyFormErrors = {};

	if (values.name === '') errors.name = t.company.nameMissing;
	for (const field of ['name', 'address', 'city', 'accountHolder', 'phone'] as const) {
		if (values[field].length > MAX_TEXT_LENGTH) errors[field] = t.invalid.tooLong(MAX_TEXT_LENGTH);
	}
	const vatScheme = values.vatScheme;
	if (!isVatScheme(vatScheme)) errors.vatScheme = t.company.vatSchemeMissing;

	const vatPeriod = VAT_PERIODS.find((period) => period === values.vatPeriod);
	if (!vatPeriod) errors.vatPeriod = t.company.vatPeriodMissing;

	const checks: [CompanyField, Checked][] = [
		['postcode', checkPostcode(values.postcode, t)],
		['kvk', checkKvk(values.kvk, t)],
		['vatId', checkVatId(values.vatId, t)],
		['iban', checkIban(values.iban, t)],
		['email', checkEmail(values.email, t)],
		['paymentTermDays', checkDays(values.paymentTermDays, 0, 90, t)]
	];
	for (const [field, result] of checks) {
		if (result.ok) values[field] = result.value;
		else errors[field] = result.error;
	}

	if (Object.keys(errors).length > 0 || !isVatScheme(vatScheme) || !vatPeriod) {
		return { values, errors };
	}
	return {
		values,
		errors,
		company: { ...values, vatScheme, vatPeriod, paymentTermDays: Number(values.paymentTermDays) }
	};
}

/** The details an invoice cannot do without. */
export type InvoiceDetail = 'name' | 'address' | 'postcode' | 'city' | 'kvk' | 'vatId' | 'iban';

/**
 * Lists what is still missing before invoices can be made. Empty when complete.
 * A VAT identification number is only needed by a business that charges VAT:
 * the invoice requirements apply to those who are obliged to invoice for VAT.
 */
export function missingForInvoices(company: Company): InvoiceDetail[] {
	const needed: InvoiceDetail[] = ['name', 'address', 'postcode', 'city', 'kvk'];
	if (company.vatScheme === 'standard') needed.push('vatId');
	needed.push('iban');
	return needed.filter((field) => company[field] === '');
}
