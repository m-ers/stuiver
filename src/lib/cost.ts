import { MAX_TEXT_LENGTH } from './client.ts';
import { nameKey } from './plain-text.ts';
import type { VatScheme } from './company.ts';
import {
	DEFAULT_YEARS,
	isDepreciable,
	MAX_YEARS,
	MIN_YEARS,
	type Depreciation
} from './depreciation.ts';
import {
	addDays,
	isIsoDate,
	latestWhenPast,
	parseDateInput,
	todayInTheNetherlands,
	yearOf,
	type IsoDate
} from './dates.ts';
import type { Texts } from './i18n/index.ts';
import { formatAmountInput, formatMoney, parseMoney, type Cents } from './money.ts';
import { hasRules, RULE_YEARS, rulesFor } from './tax/rules/index.ts';
import type { Purchase, PurchaseVat } from './tax/vat-return.ts';
import { vatFromInclusive, vatOnExclusive } from './tax/vat.ts';

/*
  A cost is something the business paid for: one receipt or invoice of a supplier, with
  what it was for and the VAT on it. Costs and invoices together are the source of the
  bookkeeping; the VAT return and the year overview are worked out from them.
*/

/** What a cost was for. The year overview adds costs up per category. */
export const COST_CATEGORIES = [
	'purchases',
	'office',
	'software',
	'phone',
	'travel',
	'marketing',
	'premises',
	'insurance',
	'training',
	'administration',
	'hospitality',
	'equipment',
	'other'
] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number];

/**
 * The VAT on a cost, as the receipt shows it.
 * - high, low: Dutch VAT at one rate, inside the amount that was paid.
 * - mixed: Dutch VAT at more than one rate, or an amount of VAT that does not follow from
 *   one rate. The VAT is typed over from the receipt.
 * - none: no VAT on the receipt, or VAT of another country.
 * - reverse: a Dutch supplier reversed the VAT ("btw verlegd").
 * - eu, outside-eu: a business abroad sent an invoice without VAT, as happens with
 *   software subscriptions. The VAT is then owed here and deducted again.
 * In the last three cases the amount on the invoice holds no VAT; Stuiver works it out at
 * the high rate, which is the rate for nearly all services.
 */
export const COST_VAT_KINDS = [
	'high',
	'low',
	'mixed',
	'none',
	'reverse',
	'eu',
	'outside-eu'
] as const;
export type CostVat = (typeof COST_VAT_KINDS)[number];

const OWED_HERE: readonly CostVat[] = ['reverse', 'eu', 'outside-eu'];
/** Whether the VAT is not on the invoice but owed by the buyer. */
export const isOwedHere = (kind: CostVat) => OWED_HERE.includes(kind);

/**
 * The kinds of VAT the form asks about. A business that deducts nothing is only asked
 * whether the VAT was left to it to report ('none' stands for every receipt where it was not).
 */
export const costVatChoices = (scheme: VatScheme): readonly CostVat[] =>
	scheme === 'standard' ? COST_VAT_KINDS : ['none', ...OWED_HERE];

/** What a cost was paid with: the business account, or private money. */
export const PAID_WITH = ['business', 'private'] as const;
export type PaidWith = (typeof PAID_WITH)[number];

export type CostDetails = {
	date: IsoDate;
	supplier: string;
	description: string;
	category: CostCategory;
	/** The amount on the receipt: what was paid, with the Dutch VAT that is on it. */
	total: Cents;
	vat: CostVat;
	/** The Dutch VAT: on the receipt, or owed here when the supplier charged none. */
	vatAmount: Cents;
	/** The part of that VAT the business may deduct. */
	deductibleVat: Cents;
	paidWith: PaidWith;
	/** Set for a purchase that is depreciated; absent or null for one that counts at once. */
	depreciation?: Depreciation | null;
	/** Set for an invoice of a supplier; absent or null for a receipt, paid on the spot. */
	invoice?: PurchaseInvoice | null;
};

/** What an invoice of a supplier has that a receipt has not. It is paid in full or not. */
export type PurchaseInvoice = {
	/** The number the supplier gave it; empty when it was left out. */
	number: string;
	dueDate: IsoDate;
	/** Null while it is still owed. */
	paidDate: IsoDate | null;
};

/** The days to pay in, when an invoice is entered without a due date. */
export const DEFAULT_TERM_DAYS = 30;

type Payable = Pick<CostDetails, 'total' | 'invoice'>;

export const isOwed = (cost: Payable): boolean =>
	Boolean(cost.invoice) && cost.invoice!.paidDate === null;

/** Owed and past its due date. Money that is still to come from a supplier is never late. */
export const isLate = (cost: Payable, today: IsoDate): boolean =>
	isOwed(cost) && cost.total > 0 && cost.invoice!.dueDate < today;

/** What is still to be paid to suppliers, and the part of it that is late. */
export function owedTo(costs: readonly Payable[], today: IsoDate): { owed: Cents; late: Cents } {
	let owed = 0;
	let late = 0;
	for (const cost of costs) {
		if (isOwed(cost)) owed += cost.total;
		if (isLate(cost, today)) late += cost.total;
	}
	return { owed, late };
}

/**
 * How a cost stands. A receipt was paid on the spot; a draft is not a cost yet. What a supplier
 * gives back with an invoice below zero is still to be received.
 */
export type CostState = 'draft' | 'open' | 'receive' | 'late' | 'paid';

export const costState = (cost: Payable, today: IsoDate): Exclude<CostState, 'draft'> => {
	if (!isOwed(cost)) return 'paid';
	if (isLate(cost, today)) return 'late';
	return cost.total < 0 ? 'receive' : 'open';
};

/** A number without what people write differently: spaces and capitals. */
const plainNumber = (number: string) => number.replace(/\s+/g, '').toLowerCase();

/** A contact to pick as supplier, with what their last cost had when there is one. */
export type KnownSupplier = {
	name: string;
	date?: IsoDate;
	category?: CostCategory;
	vat?: CostVat;
};

/** What a form knows of the costs that are entered, to warn about one that is entered twice. */
export type KnownCost = {
	id: number;
	supplier: string;
	date: IsoDate;
	total: Cents;
	/** The number of the invoice, or empty. */
	number: string;
};

export const knownCosts = (costs: readonly Cost[]): KnownCost[] =>
	costs.map(({ id, supplier, date, total, invoice }) => ({
		id,
		supplier,
		date,
		total,
		number: invoice?.number ?? ''
	}));

/**
 * The known supplier that is perhaps meant by a name that is new: the first one that has what
 * was typed at the start of a word, as "KPN Zakelijk" for "kpn".
 */
export function supplierMeant(
	typed: string,
	suppliers: readonly Pick<KnownSupplier, 'name'>[]
): string | undefined {
	const name = nameKey(typed);
	if (name === '' || suppliers.some((one) => nameKey(one.name) === name)) return undefined;
	return suppliers.find((one) => ` ${nameKey(one.name)}`.includes(` ${name}`))?.name;
}

/** Whether another invoice of this supplier has the same number. */
export function hasSameNumber(
	supplier: string,
	number: string,
	others: readonly Pick<KnownCost, 'id' | 'supplier' | 'number'>[],
	id?: number
): boolean {
	const name = nameKey(supplier);
	const wanted = plainNumber(number);
	return (
		wanted !== '' &&
		others.some(
			(one) => one.id !== id && nameKey(one.supplier) === name && plainNumber(one.number) === wanted
		)
	);
}

/**
 * Whether a receipt is too little to deduct this VAT on: above the limit of the year a full
 * invoice is needed.
 */
export const needsFullInvoice = (total: Cents, deductibleVat: Cents, year: number): boolean =>
	deductibleVat > 0 && total > rulesFor(year).simplifiedInvoiceLimit;

export type Cost = CostDetails & {
	id: number;
	/** The contact the supplier is. */
	contactId?: number;
	/** The movement on the bank it is tied to, when there is one. */
	bankLineId?: number;
	/** The photo or PDF that was kept with it, if any. */
	receipt: { name: string; type: ReceiptType; size: number } | null;
};

/** The amount without VAT. Where the VAT is owed here, the invoice held none. */
export const baseOf = (cost: Pick<CostDetails, 'total' | 'vat' | 'vatAmount'>): Cents =>
	isOwedHere(cost.vat) ? cost.total : cost.total - cost.vatAmount;

/**
 * What the business bears itself: the amount without VAT, and the VAT it cannot deduct.
 * This is the figure that lowers the profit.
 */
export const burdenOf = (
	cost: Pick<CostDetails, 'total' | 'vat' | 'vatAmount' | 'deductibleVat'>
): Cents => baseOf(cost) + cost.vatAmount - cost.deductibleVat;

const PURCHASE_VAT: Record<CostVat, PurchaseVat> = {
	high: 'dutch',
	low: 'dutch',
	mixed: 'dutch',
	none: 'none',
	reverse: 'reverse',
	eu: 'eu',
	'outside-eu': 'outside-eu'
};

/** The cost as the VAT return counts it. */
export function toPurchase(cost: CostDetails): Purchase {
	return {
		vat: PURCHASE_VAT[cost.vat],
		base: baseOf(cost),
		vatAmount: cost.vatAmount,
		deductibleVat: cost.deductibleVat
	};
}

/**
 * The VAT on a cost and what of it may be deducted.
 *
 * A business in the small-business scheme (KOR) or with only exempt work deducts nothing:
 * the VAT on a receipt is simply part of the cost. VAT that is reversed to it, or that a
 * supplier abroad left out, is still owed: it has to file a return for it and cannot deduct
 * it ("Neemt u diensten af waarbij de btw naar u wordt verlegd? Dan moet u wél
 * btw-aangifte doen. [...] U hebt dan geen recht om deze btw af te trekken."
 * Belastingdienst, "Btw-aangifte als u diensten afneemt van leveranciers uit landen buiten
 * de EU", read 23 December 2026 as quoted by a search engine). Nor is the VAT on
 * food and drink in a restaurant or café deductible (category "hospitality"); see the
 * notes at `Purchase` in tax/vat-return.ts.
 */
export function vatOf(
	input: { date: IsoDate; total: Cents; vat: CostVat; typedVat: Cents; category: CostCategory },
	scheme: VatScheme
): Pick<CostDetails, 'vat' | 'vatAmount' | 'deductibleVat'> {
	const deducts = scheme === 'standard';
	if (!deducts && !isOwedHere(input.vat)) return { vat: 'none', vatAmount: 0, deductibleVat: 0 };
	const { high, low } = rulesFor(yearOf(input.date)).vatRates;
	const vatAmount =
		input.vat === 'high'
			? vatFromInclusive(input.total, high)
			: input.vat === 'low'
				? vatFromInclusive(input.total, low)
				: input.vat === 'mixed'
					? input.typedVat
					: input.vat === 'none'
						? 0
						: vatOnExclusive(input.total, high);
	return {
		vat: input.vat,
		vatAmount,
		deductibleVat: !deducts || input.category === 'hospitality' ? 0 : vatAmount
	};
}

/**
 * The scheme under which a saved cost is changed: the one it was saved under, as far as the
 * cost shows it, so that a later change of scheme neither drops VAT that was deducted nor
 * deducts VAT that was not. A cost without VAT says nothing, and neither does owed VAT on
 * food and drink, which nobody deducts: those follow the scheme of now.
 */
export function schemeForEdit(cost: CostDetails, current: VatScheme): VatScheme {
	if (cost.vat === 'none') return current;
	if (!isOwedHere(cost.vat) || cost.deductibleVat !== 0) return 'standard';
	if (cost.category === 'hospitality') return current;
	return current === 'standard' ? 'kor' : current;
}

export type CostFormValues = {
	date: string;
	supplier: string;
	description: string;
	category: string;
	total: string;
	vat: string;
	vatAmount: string;
	paidWith: string;
	/** "1" when the purchase is used for more than a year. */
	depreciate: string;
	usefulYears: string;
	residualValue: string;
	/** "receipt" or "invoice". */
	kind: string;
	invoiceNumber: string;
	dueDate: string;
	/** "1" when an invoice has been paid already. */
	paid: string;
	paidDate: string;
};
export type CostFormErrors = Partial<Record<keyof CostFormValues | 'receipt', string>>;

const MAX_NUMBER = 60;
const MAX_DESCRIPTION = 200;
/** Ten million euros: more than that is a typing mistake. */
const MAX_AMOUNT = 1_000_000_000;

export const emptyCostForm = (today: IsoDate): CostFormValues => ({
	date: today,
	supplier: '',
	description: '',
	category: '',
	total: '',
	vat: 'high',
	vatAmount: '',
	paidWith: 'business',
	depreciate: '',
	usefulYears: String(DEFAULT_YEARS),
	residualValue: '',
	kind: 'receipt',
	invoiceNumber: '',
	dueDate: '',
	paid: '',
	paidDate: today
});

export function toCostForm(
	cost: CostDetails,
	locale: string,
	today: IsoDate = todayInTheNetherlands()
): CostFormValues {
	return {
		date: cost.date,
		supplier: cost.supplier,
		description: cost.description,
		category: cost.category,
		total: formatAmountInput(cost.total, locale),
		vat: cost.vat,
		vatAmount: cost.vat === 'mixed' ? formatAmountInput(cost.vatAmount, locale) : '',
		paidWith: cost.paidWith,
		depreciate: cost.depreciation ? '1' : '',
		usefulYears: String(cost.depreciation?.years ?? DEFAULT_YEARS),
		residualValue: cost.depreciation?.residualValue
			? formatAmountInput(cost.depreciation.residualValue, locale)
			: '',
		kind: cost.invoice ? 'invoice' : 'receipt',
		invoiceNumber: cost.invoice?.number ?? '',
		dueDate: cost.invoice?.dueDate ?? '',
		paid: cost.invoice?.paidDate ? '1' : '',
		paidDate: cost.invoice?.paidDate ?? today
	};
}

/**
 * The form for a new cost that starts from an earlier one: everything of it except the date,
 * which is today, and the receipt. A business that deducts nothing is not asked for the VAT
 * on a receipt, so none comes along.
 */
export function copyCostForm(
	cost: CostDetails,
	scheme: VatScheme,
	locale: string,
	today: IsoDate
): CostFormValues {
	// Another invoice has a number and days of its own, and is not paid yet.
	const values = {
		...toCostForm(cost, locale),
		date: today,
		invoiceNumber: '',
		dueDate: '',
		paid: '',
		paidDate: today
	};
	return costVatChoices(scheme).includes(cost.vat)
		? values
		: { ...values, vat: 'none', vatAmount: '' };
}

const among = <T extends string>(values: readonly T[], value: string): T | null =>
	values.includes(value as T) ? (value as T) : null;

/**
 * Reads the form of a cost and checks it. `schemeAt` says how the business stands towards VAT
 * on the date of the cost: that decides whether the VAT is asked and deducted.
 */
export function readCostForm(
	form: FormData,
	schemeAt: (date: IsoDate) => VatScheme,
	t: Texts,
	today: IsoDate = todayInTheNetherlands()
): { values: CostFormValues; errors: CostFormErrors; cost?: CostDetails } {
	const text = (name: string) => {
		const raw = form.get(name);
		return typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
	};
	// What was bought or paid lies behind us: in January "28-12" is last December.
	const latest = latestWhenPast(today);
	const date = parseDateInput(text('date'), today, latest) ?? text('date');
	const scheme = schemeAt(isIsoDate(date) ? date : today);
	const values: CostFormValues = {
		date,
		supplier: text('supplier'),
		description: text('description'),
		category: text('category'),
		total: text('total'),
		// Without deduction a rate that is sent along means nothing: only owed VAT does.
		vat: scheme === 'standard' || isOwedHere(text('vat') as CostVat) ? text('vat') : 'none',
		vatAmount: text('vatAmount'),
		paidWith: text('paidWith') || 'business',
		depreciate: text('depreciate'),
		usefulYears: text('usefulYears') || String(DEFAULT_YEARS),
		residualValue: text('residualValue'),
		kind: text('kind') === 'invoice' ? 'invoice' : 'receipt',
		invoiceNumber: text('invoiceNumber'),
		dueDate: parseDateInput(text('dueDate'), today) ?? text('dueDate'),
		paid: text('paid'),
		paidDate: parseDateInput(text('paidDate'), today, latest) ?? (text('paidDate') || today)
	};
	const errors: CostFormErrors = {};
	const e = t.costs.invalid;

	if (!isIsoDate(values.date)) errors.date = e.date;
	else if (yearOf(values.date) < RULE_YEARS[0]!) errors.date = e.yearTooEarly(RULE_YEARS[0]!);
	else if (!hasRules(yearOf(values.date))) errors.date = e.yearUnknown(yearOf(values.date));
	else if (values.date > today) errors.date = e.dateInFuture;

	if (values.supplier === '') errors.supplier = e.supplierMissing;
	else if (values.supplier.length > MAX_TEXT_LENGTH) {
		errors.supplier = t.invalid.tooLong(MAX_TEXT_LENGTH);
	}
	if (values.description.length > MAX_DESCRIPTION) {
		errors.description = t.invalid.tooLong(MAX_DESCRIPTION);
	}

	const category = among(COST_CATEGORIES, values.category);
	if (!category) errors.category = e.categoryMissing;

	const paidWith = among(PAID_WITH, values.paidWith);
	if (!paidWith) errors.paidWith = e.paidWith;

	const total = values.total === '' ? null : parseMoney(values.total);
	if (values.total === '') errors.total = e.amountMissing;
	else if (total === null) errors.total = e.amount;
	else if (total === 0) errors.total = e.amountZero;
	else if (Math.abs(total) > MAX_AMOUNT) errors.total = e.amountTooLarge;

	const vat = among(COST_VAT_KINDS, values.vat);
	if (!vat) errors.vat = e.vat;

	// The VAT is typed only where it does not follow from the amount and one rate.
	let typedVat = 0;
	if (vat === 'mixed') {
		const amount = values.vatAmount === '' ? null : parseMoney(values.vatAmount);
		if (values.vatAmount === '') errors.vatAmount = e.vatAmountMissing;
		else if (amount === null) errors.vatAmount = e.amount;
		else if (total !== null && total !== 0) {
			// The VAT is a part of the amount, and has its sign: below zero on a refund.
			const within = total > 0 ? amount >= 0 && amount < total : amount <= 0 && amount > total;
			if (!within) errors.vatAmount = e.vatAmountTooLarge;
			else typedVat = amount;
		}
	} else {
		values.vatAmount = '';
	}

	// Depreciation is asked for a large enough purchase only, which shows once the amount
	// and its VAT are known. What is sent along for a smaller one means nothing.
	const vatted =
		total !== null && vat && category && !errors.date && !errors.total
			? vatOf({ date: values.date, total, vat, typedVat, category }, scheme)
			: null;
	const burden = vatted && total !== null ? burdenOf({ total, ...vatted }) : null;
	let depreciation: Depreciation | null = null;
	if (burden !== null && !isDepreciable(burden, yearOf(values.date))) values.depreciate = '';
	if (values.depreciate !== '1') {
		Object.assign(values, {
			depreciate: '',
			usefulYears: String(DEFAULT_YEARS),
			residualValue: ''
		});
	} else {
		const years = /^\d{1,2}$/.test(values.usefulYears) ? Number(values.usefulYears) : 0;
		if (years < MIN_YEARS || years > MAX_YEARS) {
			errors.usefulYears = e.usefulYears(MIN_YEARS, MAX_YEARS);
		}
		const residualValue = values.residualValue === '' ? 0 : parseMoney(values.residualValue);
		if (residualValue === null || residualValue < 0) errors.residualValue = e.amount;
		else if (burden !== null && residualValue >= burden) {
			errors.residualValue = e.residualValueTooLarge(formatMoney(burden, t.locale));
		} else depreciation = { years, residualValue };
	}

	let invoice: PurchaseInvoice | null = null;
	if (values.kind === 'invoice') {
		if (values.invoiceNumber.length > MAX_NUMBER) {
			errors.invoiceNumber = t.invalid.tooLong(MAX_NUMBER);
		}
		let dueDate = values.dueDate;
		if (dueDate === '') {
			dueDate = isIsoDate(values.date) ? addDays(values.date, DEFAULT_TERM_DAYS) : '';
		} else if (!isIsoDate(dueDate)) errors.dueDate = e.date;
		else if (isIsoDate(values.date) && dueDate < values.date) errors.dueDate = e.dueBeforeDate;
		let paidDate: IsoDate | null = null;
		if (values.paid === '1') {
			if (!isIsoDate(values.paidDate)) errors.paidDate = e.date;
			else if (values.paidDate > today) errors.paidDate = e.dateInFuture;
			else paidDate = values.paidDate;
		}
		invoice = { number: values.invoiceNumber, dueDate, paidDate };
	}

	if (Object.keys(errors).length > 0 || !category || !vatted || !paidWith || total === null) {
		return { values, errors };
	}
	return {
		values,
		errors,
		cost: {
			date: values.date,
			supplier: values.supplier,
			description: values.description,
			category,
			total,
			// What is still owed is not paid with anything yet.
			paidWith: invoice && !invoice.paidDate ? 'business' : paidWith,
			...vatted,
			...(depreciation && { depreciation }),
			...(invoice && { invoice })
		}
	};
}

/** The kinds of file a receipt can be. */
export const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
export type ReceiptType = (typeof RECEIPT_TYPES)[number];
/** A photo is made smaller in the browser before it is sent; this is for what is left. */
export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

/**
 * What kind of file this is, read from its first bytes and not from its name: a file is
 * shown later with the type that is found here.
 */
export function receiptTypeOf(bytes: Uint8Array): ReceiptType | null {
	const starts = (...signature: number[]) => signature.every((byte, at) => bytes[at] === byte);
	const ascii = (from: number, text: string) =>
		[...text].every((letter, at) => bytes[from + at] === letter.charCodeAt(0));
	if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
	if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
	if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'image/webp';
	if (ascii(0, '%PDF-')) return 'application/pdf';
	return null;
}

/**
 * Whether the supplier field was sent as it was opened. The cost then stays with its contact,
 * also when that was renamed or merged while the form was open.
 */
export function supplierKept(form: FormData): boolean {
	const text = (name: string) =>
		String(form.get(name) ?? '')
			.trim()
			.replace(/\s+/g, ' ');
	return form.has('supplierWas') && text('supplierWas') === text('supplier');
}

/** Whether another cost has the same supplier, date and amount: perhaps entered twice. */
export function hasDouble(
	cost: Pick<KnownCost, 'supplier' | 'date' | 'total'> & { id?: number },
	all: readonly Pick<KnownCost, 'id' | 'supplier' | 'date' | 'total'>[]
): boolean {
	const supplier = (one: { supplier: string }) => nameKey(one.supplier);
	return all.some(
		(one) =>
			one.id !== cost.id &&
			one.date === cost.date &&
			one.total === cost.total &&
			supplier(one) === supplier(cost)
	);
}
