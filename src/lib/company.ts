import type { Texts } from './i18n/index.ts';
import {
	addDays,
	isIsoDate,
	parseDateInput,
	todayInTheNetherlands,
	yearOf,
	type IsoDate
} from './dates.ts';
import { RULE_YEARS } from './tax/rules/index.ts';
import {
	checkDays,
	checkEmail,
	checkIban,
	checkKvk,
	checkPostcode,
	checkVatId,
	type Checked
} from './validation.ts';
import { nearestQuarterStart } from './vat-scheme.ts';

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
 * on request, and a year only for small amounts. "De wijziging gaat in bij de start van het
 * nieuwe aangiftetijdvak": what was before it is still filed the old way.
 * Source: Belastingdienst, "Aangiftetijdvak voor de btw: per kwartaal, per maand of per
 * jaar?" (read 2 January 2027),
 * https://www.belastingdienst.nl/wps/wcm/connect/nl/btw/content/wijziging-aangiftetijdvak-btw
 */
export const VAT_PERIODS = ['month', 'quarter', 'year'] as const;
export type VatPeriod = (typeof VAT_PERIODS)[number];

/** The years another period can start in: next year, or back to the first one Stuiver knows. */
export function vatPeriodYears(today: IsoDate): number[] {
	const last = yearOf(today) + 1;
	return Array.from({ length: last - RULE_YEARS[0]! + 1 }, (_, back) => last - back);
}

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
export type CompanyFormValues = Record<CompanyField | 'vatSchemeSince' | 'vatPeriodSince', string>;
export type CompanyFormErrors = Partial<CompanyFormValues>;

export function toFormValues(
	company: Company,
	today: IsoDate = todayInTheNetherlands()
): CompanyFormValues {
	return {
		...company,
		paymentTermDays: String(company.paymentTermDays),
		vatSchemeSince: nearestQuarterStart(today),
		vatPeriodSince: String(yearOf(today))
	};
}

const isVatScheme = (value: string): value is VatScheme =>
	(VAT_SCHEMES as readonly string[]).includes(value);

/**
 * Reads the business details form. Only the business name is required to save:
 * the rest may follow later, but whatever is filled in has to be valid. `savedScheme` is the
 * scheme chosen before, when there is one: with another one comes the day it applies from,
 * given as `since`. `periodSince` is the year from which the filing period counts.
 */
export function readCompanyForm(
	form: FormData,
	t: Texts,
	savedScheme?: VatScheme,
	today: IsoDate = todayInTheNetherlands()
): {
	values: CompanyFormValues;
	errors: CompanyFormErrors;
	company?: Company;
	since?: IsoDate;
	periodSince?: number;
} {
	const text = (field: keyof CompanyFormValues) => {
		const raw = form.get(field);
		return typeof raw === 'string' ? raw.trim() : '';
	};
	const years = vatPeriodYears(today).map(String);
	const values: CompanyFormValues = {
		name: text('name'),
		address: text('address'),
		postcode: text('postcode'),
		city: text('city'),
		kvk: text('kvk'),
		vatScheme: text('vatScheme'),
		vatSchemeSince:
			parseDateInput(text('vatSchemeSince'), today) ??
			(text('vatSchemeSince') || nearestQuarterStart(today)),
		vatPeriod: text('vatPeriod') || 'quarter',
		vatPeriodSince: years.find((year) => year === text('vatPeriodSince')) ?? String(yearOf(today)),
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

	let since: IsoDate | undefined;
	if (savedScheme && isVatScheme(vatScheme) && vatScheme !== savedScheme) {
		const day = values.vatSchemeSince;
		// A change is made ahead by a year at most; long ago is how a wrong choice is put right.
		if (text('vatSchemeSince') === '') errors.vatSchemeSince = t.company.vatSchemeSinceMissing;
		else if (!isIsoDate(day) || day < '2000-01-01' || day > addDays(today, 366)) {
			errors.vatSchemeSince = t.company.vatSchemeSinceInvalid;
		} else since = day;
	}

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
		return { values, errors, since };
	}
	const { vatSchemeSince: _since, vatPeriodSince, ...details } = values;
	return {
		values,
		errors,
		company: { ...details, vatScheme, vatPeriod, paymentTermDays: Number(values.paymentTermDays) },
		since,
		periodSince: Number(vatPeriodSince)
	};
}

/** The settings are filled in a form per subject; these are their fields. */
export const COMPANY_SECTIONS = {
	business: ['name', 'address', 'postcode', 'city', 'kvk', 'email', 'phone'],
	vat: ['vatScheme', 'vatSchemeSince', 'vatPeriod', 'vatPeriodSince', 'vatId'],
	payment: ['iban', 'accountHolder', 'paymentTermDays']
} as const satisfies Record<string, readonly (keyof CompanyFormValues)[]>;
export type CompanySection = keyof typeof COMPANY_SECTIONS;

/**
 * Reads the form of one subject. What it does not ask stays as it is, and a mistake or
 * something missing there is not its business.
 */
export function readCompanySection(
	section: CompanySection,
	form: FormData,
	current: Company,
	t: Texts,
	savedScheme?: VatScheme,
	today: IsoDate = todayInTheNetherlands()
): ReturnType<typeof readCompanyForm> {
	const fields: readonly (keyof CompanyFormValues)[] = COMPANY_SECTIONS[section];
	const whole = new FormData();
	for (const [name, value] of Object.entries(toFormValues(current, today))) {
		if (name !== 'vatSchemeSince' && name !== 'vatPeriodSince') whole.set(name, value);
	}
	for (const field of fields) whole.set(field, form.get(field) ?? '');
	const read = readCompanyForm(whole, t, savedScheme, today);
	const errors: CompanyFormErrors = Object.fromEntries(
		Object.entries(read.errors).filter(([name]) => fields.includes(name as keyof CompanyFormValues))
	);
	if (Object.keys(errors).length > 0) return { values: read.values, errors };
	const company: Company = { ...current };
	for (const field of fields) {
		if (field === 'vatSchemeSince' || field === 'vatPeriodSince') continue;
		Object.assign(company, {
			[field]: field === 'paymentTermDays' ? Number(read.values[field]) : read.values[field]
		});
	}
	return {
		values: read.values,
		errors,
		company,
		since: read.since,
		periodSince: Number(read.values.vatPeriodSince)
	};
}

/** The form where the first of the missing details is filled in. */
export function settingsFor(missing: readonly InvoiceDetail[]): string {
	const first = missing[0];
	return first === 'vatId'
		? '/settings/vat'
		: first === 'iban'
			? '/settings/payment'
			: '/settings/company';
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
