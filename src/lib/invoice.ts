import { schemeOn, type SchemeChange } from './vat-scheme.ts';
import { missingForInvoice, type ClientDetails, type ClientInvoiceDetail } from './client.ts';
import { missingForInvoices, type Company, type InvoiceDetail, type VatScheme } from './company.ts';
import {
	addDays,
	daysBetween,
	isIsoDate,
	parseDateInput,
	todayInTheNetherlands,
	yearOf,
	type IsoDate
} from './dates.ts';
import type { Texts } from './i18n/index.ts';
import { parseMoney, type Cents } from './money.ts';
import { parseQuantity, type Hundredths } from './quantity.ts';
import { hasRules, RULE_YEARS, rulesFor } from './tax/rules/index.ts';
import {
	invoiceTotals,
	isReversed,
	lineAmount,
	type InvoiceTotals,
	type SaleVat
} from './tax/vat.ts';
import { parsePeriod, periodDates } from './vat-period.ts';

/** One line of an invoice: what was supplied, how much of it and at what price. */
export type LineItem = {
	description: string;
	quantity: Hundredths;
	/** The price of one, without VAT. */
	unitPrice: Cents;
	vat: SaleVat;
	/** When it was delivered; without one, on the delivery date of the invoice. */
	period?: Period;
};

/** The first and the last day; the same day twice for a single date. */
export type Period = { from: IsoDate; to: IsoDate };

/**
 * The days on which what is on an invoice was supplied: per line the last day of its
 * period, or the delivery date for a line without one. The delivery date without lines.
 */
export function supplyDates(
	lines: readonly { period?: Period }[],
	deliveryDate: IsoDate
): IsoDate[] {
	const dates = new Set(lines.map((line) => line.period?.to ?? deliveryDate));
	return dates.size > 0 ? [...dates].sort() : [deliveryDate];
}

/**
 * The delivery date of an invoice as a whole. With a period on every line it follows from
 * those: the last day of the latest one. Otherwise it is the one that was given.
 */
export function deliveryDateOf(lines: readonly { period?: Period }[], given: IsoDate): IsoDate {
	const all = lines.length > 0 && lines.every((line) => line.period);
	return all ? supplyDates(lines, given).at(-1)! : given;
}

/**
 * Whether more than one VAT scheme applied to what is on an invoice: an invoice follows
 * one scheme, that of the time of supply.
 */
export function mixedSchemes(
	history: readonly SchemeChange[],
	lines: readonly { period?: Period }[],
	deliveryDate: IsoDate
): boolean {
	const found = new Set<VatScheme>();
	for (const line of lines) {
		const { from, to } = line.period ?? { from: deliveryDate, to: deliveryDate };
		found.add(schemeOn(history, from));
		for (const change of history) {
			if (change.since > from && change.since <= to) found.add(change.scheme);
		}
	}
	return found.size > 1;
}

/** What a draft holds: everything that can still be changed. */
export type DraftInput = {
	clientId: number;
	invoiceDate: IsoDate;
	deliveryDate: IsoDate;
	reference: string;
	note: string;
	lines: LineItem[];
};

/** Money that moved for an invoice. */
export type Payment = {
	id: number;
	paidOn: IsoDate;
	/** Above zero: received from the client. Below zero: paid back to the client. */
	amount: Cents;
};

/**
 * An invoice or credit note. A draft shows your details and the client's as they are
 * now; an issued invoice shows them as they were when it was issued or last changed.
 */
export type Invoice = DraftInput & {
	id: number;
	status: 'draft' | 'issued';
	/** Null while the invoice is a draft. */
	number: string | null;
	/**
	 * Counts the changes to what the invoice says. A form names the one it was filled in
	 * for, so that an old screen cannot overwrite a newer invoice.
	 */
	revision: number;
	dueDate: IsoDate;
	/**
	 * `logoId`: the logo it shows, when the business has one, and `logoSize` how large, as a
	 * percentage. Invoices from before the size could be chosen have none: the standard one.
	 */
	seller: Company & { logoId?: number; logoSize?: number };
	buyer: ClientDetails;
	totals: InvoiceTotals;
	/** What was received and paid back, the oldest first. A credit note has none. */
	payments: Payment[];
	/** For a credit note: the invoice it corrects. */
	creditFor: {
		id: number;
		number: string;
		invoiceDate: IsoDate;
		total: Cents;
		/** The VAT scheme that invoice was issued under. */
		vatScheme: VatScheme;
		/** What that invoice charged per kind of VAT, without the VAT itself. */
		vat: { kind: SaleVat; base: Cents }[];
	} | null;
	/** The credit note that was made for this invoice, when there is one. */
	creditedBy: { id: number; number: string | null; total: Cents | null } | null;
};

/** What a list needs to know about an invoice. */
export type InvoiceSummary = {
	id: number;
	status: 'draft' | 'issued';
	number: string | null;
	clientId: number;
	clientName: string;
	invoiceDate: IsoDate;
	dueDate: IsoDate;
	/** Without VAT. */
	subtotal: Cents;
	total: Cents;
	/** What was received less what was paid back; 0 while nothing was paid. */
	paidAmount: Cents;
	isCreditNote: boolean;
	/** The total of the issued credit note for this invoice: below zero, or 0 without one. */
	creditedTotal: Cents;
};

/** The kinds of VAT a line can have, given how the business stands towards VAT. */
export function vatChoices(scheme: VatScheme): readonly SaleVat[] {
	return scheme === 'standard' ? ['high', 'low', 'zero', 'reverse-high', 'reverse-low'] : ['none'];
}

/**
 * Makes the VAT of a line fit the scheme of the business. It only changes something
 * after the scheme itself was changed while a draft was waiting.
 */
export function fitVat(kind: SaleVat, scheme: VatScheme): SaleVat {
	const choices = vatChoices(scheme);
	return choices.includes(kind) ? kind : choices[0]!;
}

export function amountOf(line: Pick<LineItem, 'quantity' | 'unitPrice'>): Cents {
	return lineAmount(line.quantity, line.unitPrice);
}

/** Adds up the lines with the VAT rates of the year of the invoice date. */
export function totalsOf(lines: readonly LineItem[], invoiceDate: IsoDate): InvoiceTotals {
	return invoiceTotals(
		lines.map((line) => ({ amount: amountOf(line), vat: line.vat })),
		rulesFor(yearOf(invoiceDate))
	);
}

/**
 * Where an invoice stands.
 * - draft: can still change, has no number.
 * - credit-note: an issued credit note.
 * - paid: paid, or there was nothing to pay.
 * - credited: a credit note took back what was not paid.
 * - late: not paid in full and past its due date.
 * - open: not paid in full yet.
 * - refund: more was paid than is asked now, so money has to go back to the client.
 */
export type InvoiceState =
	'draft' | 'credit-note' | 'paid' | 'credited' | 'late' | 'open' | 'refund';

export type Standing = Pick<
	InvoiceSummary,
	'status' | 'isCreditNote' | 'paidAmount' | 'total' | 'creditedTotal' | 'dueDate'
>;

export function invoiceState(invoice: Standing, today: IsoDate): InvoiceState {
	if (invoice.status === 'draft') return 'draft';
	if (invoice.isCreditNote) return 'credit-note';
	if (openAmount(invoice) > 0) return invoice.dueDate < today ? 'late' : 'open';
	if (owedBack(invoice) > 0) return 'refund';
	return invoice.paidAmount !== 0 || invoice.creditedTotal === 0 ? 'paid' : 'credited';
}

/**
 * What stands between a client and you for an invoice: what it asks, less what a credit
 * note took back and what was paid. Below zero the client has paid too much.
 */
function balanceOf(invoice: Standing): Cents {
	if (invoice.status === 'draft' || invoice.isCreditNote) return 0;
	return invoice.total + invoice.creditedTotal - invoice.paidAmount;
}

/** What a client still has to pay for an invoice. */
export function openAmount(invoice: Standing): Cents {
	return Math.max(0, balanceOf(invoice));
}

/** What still has to be paid back to the client of an invoice. */
export function owedBack(invoice: Standing): Cents {
	return Math.max(0, -balanceOf(invoice));
}

/**
 * Says which payments a screen showed. A form sends it along, so that a screen that was
 * left open cannot enter a payment a second time.
 */
export function paymentsSeen(payments: readonly Payment[]): string {
	return payments.map((payment) => payment.id).join('.');
}

/**
 * What clients still have to pay in all, and the part of it that is past its due date.
 */
export function outstandingOf(
	invoices: readonly Standing[],
	today: IsoDate
): { outstanding: Cents; late: Cents } {
	let outstanding = 0;
	let late = 0;
	for (const invoice of invoices) {
		const amount = openAmount(invoice);
		outstanding += amount;
		if (invoiceState(invoice, today) === 'late') late += amount;
	}
	return { outstanding, late };
}

/** A reason why an invoice cannot be issued as it is. */
export type Blocker =
	| { kind: 'company'; missing: InvoiceDetail[] }
	| { kind: 'client'; missing: ClientInvoiceDetail[] }
	| { kind: 'client-vat-id' }
	| { kind: 'no-lines' }
	| { kind: 'negative-total' }
	| { kind: 'credit-not-negative' }
	| { kind: 'credit-too-large' }
	| { kind: 'credit-before-invoice' }
	| { kind: 'mixed-schemes' };

/**
 * Checks an invoice against what it has to hold. Empty when it can be issued.
 *
 * - Your own details and the name and address of the client have to be complete.
 * - With reversed VAT the invoice states "het btw-identificatienummer van die afnemer".
 * - An invoice does not end below zero: money back goes on a credit note. A credit
 *   note ends below zero and takes back at most what the invoice charged, per kind of
 *   VAT: otherwise the VAT return would give back VAT that was never charged.
 * Sources: Belastingdienst, "Aan welke eisen moeten facturen voldoen voor uw
 * btw-administratie?" and "U maakt gebruik van de verleggingsregeling" (read
 * 23 December 2026).
 */
export function issueBlockers(invoice: Invoice): Blocker[] {
	const blockers: Blocker[] = [];
	const company = missingForInvoices(invoice.seller);
	// A credit note for an invoice with VAT shows VAT, whatever the scheme is by now.
	const showsVat = invoice.lines.some((line) => line.vat !== 'none');
	if (showsVat && invoice.seller.vatId === '' && !company.includes('vatId')) {
		company.push('vatId');
	}
	if (company.length > 0) blockers.push({ kind: 'company', missing: company });
	const client = missingForInvoice(invoice.buyer);
	if (client.length > 0) blockers.push({ kind: 'client', missing: client });
	if (invoice.lines.some((line) => isReversed(line.vat)) && invoice.buyer.vatId === '') {
		blockers.push({ kind: 'client-vat-id' });
	}
	if (invoice.lines.length === 0) {
		blockers.push({ kind: 'no-lines' });
	} else if (invoice.creditFor) {
		const original = invoice.creditFor;
		if (invoice.invoiceDate < original.invoiceDate) {
			blockers.push({ kind: 'credit-before-invoice' });
		}
		const charged = new Map(original.vat.map((group) => [group.kind, group.base]));
		// Per kind of VAT the credit note runs against the invoice, and never past it.
		const against = invoice.totals.vat.every(
			(group) =>
				group.base === 0 || Math.sign(group.base) !== Math.sign(charged.get(group.kind) ?? 0)
		);
		const within = invoice.totals.vat.every(
			(group) => Math.abs(group.base) <= Math.abs(charged.get(group.kind) ?? 0)
		);
		// An invoice that came to nothing in all is taken back by a credit note of nothing.
		const sign = invoice.totals.total;
		if (sign > 0 || (sign === 0 && original.total !== 0)) {
			blockers.push({ kind: 'credit-not-negative' });
		} else if (!within || !against || -invoice.totals.total > original.total) {
			blockers.push({ kind: 'credit-too-large' });
		}
	} else if (invoice.totals.total < 0) {
		blockers.push({ kind: 'negative-total' });
	}
	return blockers;
}

// ---------------------------------------------------------------------------
// The invoice form

export type LineValues = {
	description: string;
	quantity: string;
	unitPrice: string;
	vat: string;
	/** Left out while the line has no period. `periodTo` alone is left out for a single date. */
	periodFrom?: string;
	periodTo?: string;
};
export type LineErrors = Partial<Record<Exclude<keyof LineValues, 'vat'>, string>>;

/** What the form holds while it is being edited: everything is still text. */
export type InvoiceFormValues = {
	clientId: string;
	invoiceDate: string;
	deliveryDate: string;
	reference: string;
	note: string;
	lines: LineValues[];
};

export type InvoiceFormErrors = {
	clientId?: string;
	invoiceDate?: string;
	deliveryDate?: string;
	reference?: string;
	note?: string;
	/** Why the invoice cannot be saved as it is, when that is about more than one field. */
	blocked?: { text: string; link?: { href: string; label: string } }[];
	/** A problem with the lines as a whole, such as having none. */
	lines?: string;
	/** Per line, in the order of the values. */
	line: LineErrors[];
};

/** A client to choose, with what the form says about them once they are chosen. */
export type FormClient = {
	id: number;
	name: string;
	/** What stands under the name on the invoice. */
	address: string[];
	/** How many days they have to pay. */
	termDays: number;
};

/** What the invoice form needs next to the values themselves. */
export type InvoiceFormContext = {
	clients: FormClient[];
	/** The kinds of VAT a line may have, for the day of supply the form starts with. */
	allowedVat: SaleVat[];
	/** Where the day of supply still decides those kinds: since when each scheme applies. */
	schemes: SchemeChange[] | null;
	/** The year whose VAT rates name the choices while the date is not in a known year. */
	rulesYear: number;
	/** A credit note stays with the client of its invoice, and with its VAT rates. */
	isCreditNote: boolean;
	/** The number of the invoice, when it was issued already. Its date stays in that year. */
	issued: { year: number; number: string } | null;
	/** The revision of the invoice the form was filled in for; null for a new one. */
	revision: number | null;
};

export const MAX_LINES = 100;
const MAX_DESCRIPTION_LENGTH = 1000;
const MAX_REFERENCE_LENGTH = 100;
const MAX_NOTE_LENGTH = 2000;
/** € 10.000.000 per line: far beyond a small business, and safe to calculate with. */
const MAX_LINE_AMOUNT = 1_000_000_000;

export const emptyLine = (vat: SaleVat): LineValues => ({
	description: '',
	quantity: '1',
	unitPrice: '',
	vat
});

/**
 * The last day that an invoice date or delivery date typed without a year is taken for: half
 * a year ahead. Invoicing ahead happens, but in January "28-12" is last December.
 */
export const latestWithoutYear = (today: IsoDate): IsoDate => addDays(today, 183);

/** How far the day of supply may lie from the invoice date, either way. */
const MAX_DAYS_APART = 366;
const MAX_DESCRIPTION_BREAKS = 15;
const MAX_NOTE_BREAKS = 25;
const breaksIn = (text: string) => text.split('\n').length - 1;

/** How long a period may be, and how far ahead it may end: ten years. */
const MAX_PERIOD_DAYS = 3660;
const isNear = (date: string, other: string) =>
	date >= addDays(other, -MAX_DAYS_APART) && date <= addDays(other, MAX_DAYS_APART);
/** A line nothing was typed into. Such lines are left out when the form is read. */
const isUntouched = (line: LineValues) =>
	!line.periodFrom &&
	!line.periodTo &&
	line.description === '' &&
	line.unitPrice === '' &&
	(line.quantity === '' || line.quantity === '1');

/**
 * Reads the invoice form. `allowedVat` holds the kinds of VAT a line may have, or gives them
 * for the day of supply that was filled in.
 * `originalDate` is the date of the invoice a credit note takes back: such a note keeps
 * the day of supply of that invoice, however long ago that was.
 * Whether the client exists is for the caller to check.
 */
export function readInvoiceForm(
	form: FormData,
	allowedVat: readonly SaleVat[] | ((supplyDate: IsoDate) => readonly SaleVat[]),
	t: Texts,
	originalDate?: string,
	today: IsoDate = todayInTheNetherlands()
): { values: InvoiceFormValues; errors: InvoiceFormErrors; draft?: DraftInput } {
	const text = (name: string) => {
		const raw = form.get(name);
		return typeof raw === 'string' ? raw.trim() : '';
	};
	/** A date as it was typed, "23-12-2026"; what is no date stays as it is, to be refused. */
	const asDate = (typed: string) => parseDateInput(typed, today) ?? typed;
	const date = (name: string) =>
		parseDateInput(text(name), today, latestWithoutYear(today)) ?? text(name);
	const column = (name: string) =>
		form.getAll(name).map((raw) => (typeof raw === 'string' ? raw.trim() : ''));

	const descriptions = column('description');
	const quantities = column('quantity');
	const prices = column('unitPrice');
	const vats = column('vat');
	const froms = column('periodFrom');
	const tos = column('periodTo');
	const choices = column('periodChoice');
	const periodOfLine = (index: number) => {
		// A quick choice, such as "2027-m3" for a month, goes before what the date fields
		// hold: without JavaScript choosing cannot fill those in.
		const chosen = parsePeriod(choices[index] ?? '');
		const { from, to } = chosen
			? periodDates(chosen)
			: { from: asDate(froms[index] ?? ''), to: asDate(tos[index] ?? '') };
		// One date, in either field, is a single day.
		const start = from || to;
		return {
			...(start && { periodFrom: start }),
			...(to && to !== start && { periodTo: to })
		};
	};
	const typed = descriptions
		.map((description, index): LineValues => ({
			// Lines may hold line breaks; other runs of white space are tidied.
			description: description.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' '),
			quantity: quantities[index] ?? '',
			unitPrice: prices[index] ?? '',
			vat: vats[index] ?? '',
			...periodOfLine(index)
		}))
		.filter((line) => !isUntouched(line));

	const values: InvoiceFormValues = {
		clientId: text('clientId'),
		invoiceDate: date('invoiceDate'),
		deliveryDate: date('deliveryDate'),
		reference: text('reference').replace(/\s+/g, ' '),
		// Tabs have no place on paper; other white space stays as it was typed.
		note: text('note').replace(/\r\n?/g, '\n').replace(/\t/g, ' '),
		lines: typed
	};
	const errors: InvoiceFormErrors = { line: typed.map(() => ({})) };
	let failed = false;
	const fail = () => {
		failed = true;
	};

	if (!/^[1-9]\d{0,14}$/.test(values.clientId)) {
		errors.clientId = t.invoices.invalid.client;
		fail();
	}
	if (!isIsoDate(values.invoiceDate)) {
		errors.invoiceDate = t.invoices.invalid.date;
		fail();
	} else if (!hasRules(yearOf(values.invoiceDate))) {
		const [year, first] = [yearOf(values.invoiceDate), RULE_YEARS[0]!];
		errors.invoiceDate =
			year < first ? t.invoices.invalid.yearTooEarly(first) : t.invoices.invalid.yearUnknown(year);
		fail();
	}
	// With a period on every line the delivery date follows from them, whatever was typed.
	const periods = typed.map(({ periodFrom: from, periodTo: to = from }) =>
		from && to && isIsoDate(from) && isIsoDate(to) ? { period: { from, to } } : {}
	);
	const followed = deliveryDateOf(periods, '');
	// Left empty, the delivery was on the day of the invoice: by far the most common case.
	if (followed !== '' || values.deliveryDate === '') {
		// Nothing to check.
	} else if (!isIsoDate(values.deliveryDate)) {
		errors.deliveryDate = t.invoices.invalid.date;
		fail();
	} else if (
		isIsoDate(values.invoiceDate) &&
		// The day of supply decides which VAT return the invoice belongs to, so a slip of
		// the keys such as 1926 for 2026 is not let through.
		!isNear(values.deliveryDate, values.invoiceDate) &&
		!(originalDate && isNear(values.deliveryDate, originalDate))
	) {
		errors.deliveryDate = t.invoices.invalid.deliveryFarOff;
		fail();
	}
	if (values.reference.length > MAX_REFERENCE_LENGTH) {
		errors.reference = t.invalid.tooLong(MAX_REFERENCE_LENGTH);
		fail();
	}
	if (values.note.length > MAX_NOTE_LENGTH) {
		errors.note = t.invalid.tooLong(MAX_NOTE_LENGTH);
		fail();
	} else if (breaksIn(values.note) > MAX_NOTE_BREAKS) {
		errors.note = t.invoices.invalid.tooManyBreaks(MAX_NOTE_BREAKS);
		fail();
	}

	if (typed.length === 0) {
		errors.lines = t.invoices.invalid.noLines;
		fail();
	} else if (typed.length > MAX_LINES) {
		errors.lines = t.invoices.invalid.tooManyLines(MAX_LINES);
		fail();
	}

	const supplied = [followed, values.deliveryDate, values.invoiceDate].find(isIsoDate) ?? today;
	const allowed = typeof allowedVat === 'function' ? allowedVat(supplied) : allowedVat;
	const lines: LineItem[] = [];
	typed.forEach((line, index) => {
		const problems = errors.line[index]!;
		if (line.description === '') problems.description = t.invoices.invalid.description;
		else if (line.description.length > MAX_DESCRIPTION_LENGTH) {
			problems.description = t.invalid.tooLong(MAX_DESCRIPTION_LENGTH);
		} else if (breaksIn(line.description) > MAX_DESCRIPTION_BREAKS) {
			problems.description = t.invoices.invalid.tooManyBreaks(MAX_DESCRIPTION_BREAKS);
		}
		const quantity = parseQuantity(line.quantity);
		if (quantity === null) problems.quantity = t.invoices.invalid.quantity;
		const unitPrice = parseMoney(line.unitPrice);
		if (unitPrice === null) problems.unitPrice = t.invoices.invalid.price;
		// A kind that is not on offer (any more) becomes the first one that is, as happens
		// to a draft when the VAT scheme of the business changes.
		const vat = allowed.find((kind) => kind === line.vat) ?? allowed[0]!;
		line.vat = vat;
		if (
			quantity !== null &&
			unitPrice !== null &&
			Math.abs(quantity * unitPrice) / 100 > MAX_LINE_AMOUNT
		) {
			problems.unitPrice = t.invoices.invalid.tooLarge;
		}
		const from = line.periodFrom;
		const to = line.periodTo ?? from;
		if (from !== undefined && to !== undefined) {
			if (!isIsoDate(from)) problems.periodFrom = t.invoices.invalid.date;
			if (!isIsoDate(to)) {
				if (line.periodTo !== undefined) problems.periodTo = t.invoices.invalid.date;
			} else if (isIsoDate(from) && to < from) problems.periodTo = t.invoices.invalid.periodOrder;
			else if (
				isIsoDate(from) &&
				isIsoDate(values.invoiceDate) &&
				// The end can decide the VAT period, so as for the delivery date a slip of the
				// keys is not let through: not ended more than a year before the invoice.
				(daysBetween(from, to) > MAX_PERIOD_DAYS ||
					daysBetween(values.invoiceDate, to) > MAX_PERIOD_DAYS ||
					(to < addDays(values.invoiceDate, -MAX_DAYS_APART) &&
						!(originalDate && to >= addDays(originalDate, -MAX_DAYS_APART))))
			) {
				const single = line.periodTo === undefined;
				problems[single ? 'periodFrom' : 'periodTo'] = t.invoices.invalid.periodFarOff;
			}
		}
		if (Object.keys(problems).length > 0) fail();
		else
			lines.push({
				description: line.description,
				quantity: quantity!,
				unitPrice: unitPrice!,
				vat,
				...(from !== undefined && { period: { from, to: to! } })
			});
	});

	if (failed) return { values, errors };
	return {
		values,
		errors,
		draft: {
			clientId: Number(values.clientId),
			invoiceDate: values.invoiceDate,
			deliveryDate: followed || values.deliveryDate || values.invoiceDate,
			reference: values.reference,
			note: values.note,
			lines
		}
	};
}

export function hasFormErrors(errors: InvoiceFormErrors): boolean {
	const { line, ...rest } = errors;
	return Object.keys(rest).length > 0 || line.some((problems) => Object.keys(problems).length > 0);
}

/**
 * Reads the number the next invoice of a year should get, as typed under Settings: the
 * part after the year. Gives null for anything that is not a whole number from 1 up to
 * 999999.
 */
export function parseSequence(input: string): number | null {
	const text = input.trim();
	if (!/^\d{1,6}$/.test(text)) return null;
	const sequence = Number(text);
	return sequence >= 1 ? sequence : null;
}

/**
 * An invoice that would get more than is open on it. `owed` is what the client had paid
 * too much already.
 */
export type Over = { number: string; open: Cents; amount: Cents; owed?: Cents };
