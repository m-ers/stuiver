import { settingsFor } from '#lib/company.ts';
import type Database from 'better-sqlite3';
import { todayInTheNetherlands, yearOf, type IsoDate } from '../dates.ts';
import type { Texts } from '../i18n/index.ts';
import {
	emptyLine,
	readInvoiceForm,
	vatChoices,
	type Blocker,
	type FormClient,
	type Invoice,
	type InvoiceFormContext,
	type InvoiceFormErrors,
	type InvoiceFormValues,
	type LineValues
} from '../invoice.ts';
import { parseInvoiceNumber } from '../invoice-number.ts';
import { hasRules, RULE_YEARS } from '../tax/rules/index.ts';
import { SALE_VAT_KINDS, type SaleVat } from '../tax/vat.ts';
import { schemeOn } from '../vat-scheme.ts';
import { getClient, listClients } from './clients.ts';
import { getCompany, vatSchemes } from './company.ts';
import { invoicePdf } from './invoice-files.ts';
import { createDraft, getInvoice, mixesSchemes, updateInvoice } from './invoices.ts';
import { parseId } from './params.ts';

/**
 * The kinds of VAT the lines of an invoice may have: those of the VAT scheme of the
 * business on the day of supply. A credit note has those of the invoice it corrects, and an issued invoice
 * those of the scheme it was issued under.
 */
export function allowedVatFor(
	db: Database.Database,
	invoice: Invoice | undefined,
	supplyDate: IsoDate
): SaleVat[] {
	if (invoice?.creditFor) {
		const kinds = new Set(invoice.creditFor.vat.map((group) => group.kind));
		return SALE_VAT_KINDS.filter((kind) => kinds.has(kind));
	}
	const scheme =
		invoice?.status === 'issued' ? invoice.seller.vatScheme : schemeOn(vatSchemes(db), supplyDate);
	return [...vatChoices(scheme)];
}

/**
 * What the form shows of a client: their address, and the days they have to pay. Saving takes
 * these as they are known today, for an invoice that was issued before as well.
 */
function formClients(db: Database.Database): FormClient[] {
	const usual = getCompany(db).paymentTermDays;
	return listClients(db).map((client) => ({
		id: client.id,
		name: client.name,
		address: [
			client.contact,
			client.address,
			[client.postcode, client.city].filter(Boolean).join(' ')
		].filter(Boolean),
		termDays: client.paymentTermDays ?? usual
	}));
}

export function invoiceFormContext(
	db: Database.Database,
	today: IsoDate,
	invoice?: Invoice
): InvoiceFormContext {
	// A credit note is added up with the VAT rates of the invoice it corrects.
	const year = yearOf(invoice?.creditFor?.invoiceDate ?? today);
	return {
		clients: formClients(db),
		allowedVat: allowedVatFor(db, invoice, invoice?.deliveryDate ?? today),
		schemes: invoice?.creditFor || invoice?.status === 'issued' ? null : vatSchemes(db),
		rulesYear: hasRules(year) ? year : RULE_YEARS.at(-1)!,
		isCreditNote: Boolean(invoice?.creditFor),
		issued: invoice?.number
			? { year: parseInvoiceNumber(invoice.number)!.year, number: invoice.number }
			: null,
		revision: invoice?.revision ?? null
	};
}

/** The form for a new invoice: dated today, with one line to start typing in. */
export function newInvoiceForm(
	allowedVat: readonly SaleVat[],
	clientId: number | null,
	today: IsoDate = todayInTheNetherlands()
): InvoiceFormValues {
	return {
		clientId: clientId === null ? '' : String(clientId),
		invoiceDate: today,
		// Empty: delivered on the day of the invoice.
		deliveryDate: '',
		reference: '',
		note: '',
		lines: [emptyLine(allowedVat[0]!)]
	};
}

/** A number as it is typed into a field: a decimal comma in Dutch, no thousands points. */
const typed = (value: number, locale: string, minDecimals: number) =>
	new Intl.NumberFormat(locale, {
		minimumFractionDigits: minDecimals,
		maximumFractionDigits: 2,
		useGrouping: false
	}).format(value);

/** An invoice as the form shows it: "1250,00" for the price and "7,5" for the number. */
export function toInvoiceForm(invoice: Invoice, locale: string): InvoiceFormValues {
	return {
		clientId: String(invoice.clientId),
		invoiceDate: invoice.invoiceDate,
		// A draft that was delivered on the day of the invoice shows no delivery date, so the
		// two keep going together. An invoice that has its number shows the date it states:
		// changing its invoice date must not move the delivery, which decides the VAT period.
		// With a period on every line it follows from those, and is not one that was typed.
		deliveryDate:
			invoice.lines.every((line) => line.period) ||
			(invoice.number === null && invoice.deliveryDate === invoice.invoiceDate)
				? ''
				: invoice.deliveryDate,
		reference: invoice.reference,
		note: invoice.note,
		lines: invoice.lines.map((line): LineValues => ({
			description: line.description,
			quantity: typed(line.quantity / 100, locale, 0),
			unitPrice: typed(line.unitPrice / 100, locale, 2),
			vat: line.vat,
			...(line.period && { periodFrom: line.period.from }),
			...(line.period && line.period.to !== line.period.from && { periodTo: line.period.to })
		}))
	};
}

/** A reason why an invoice cannot be issued, as a sentence and where to do something about it. */
export function explainBlocker(blocker: Blocker, invoice: Invoice, t: Texts) {
	const b = t.invoices.blockers;
	const list = (words: string[]) =>
		new Intl.ListFormat(t.locale, { style: 'long', type: 'conjunction' }).format(words);
	// After saving there, the way leads back to this invoice.
	const back = `?back=/invoices/${invoice.id}`;
	const client = { href: `/contacts/${invoice.clientId}/edit${back}`, label: b.completeClient };
	const original = invoice.creditFor?.number ?? '';
	switch (blocker.kind) {
		case 'company':
			return {
				text: b.company(list(blocker.missing.map((detail) => t.company.missing[detail]))),
				link: { href: `${settingsFor(blocker.missing)}${back}`, label: b.completeCompany }
			};
		case 'client':
			return {
				text: b.client(list(blocker.missing.map((detail) => t.clients.missing[detail]))),
				link: client
			};
		case 'client-vat-id':
			return { text: b.clientVatId, link: client };
		case 'no-lines':
			return { text: b.noLines };
		case 'negative-total':
			return { text: b.negativeTotal };
		case 'credit-not-negative':
			return { text: b.creditNotNegative };
		case 'credit-too-large':
			return { text: b.creditTooLarge(original) };
		case 'mixed-schemes':
			return { text: b.mixedSchemes };
		case 'credit-before-invoice':
			return { text: b.creditBeforeInvoice(original) };
	}
}

export type SavedForm =
	{ ok: true; id: number } | { ok: false; values: InvoiceFormValues; errors: InvoiceFormErrors };

/**
 * Reads the invoice form and saves what it holds: as a new draft, or as a change to the
 * invoice that is given. A change to an issued invoice also draws its PDF anew.
 */
export async function saveInvoiceForm(
	db: Database.Database,
	form: FormData,
	t: Texts,
	existing?: Invoice
): Promise<SavedForm> {
	const { values, errors, draft } = readInvoiceForm(
		form,
		(supplyDate) => allowedVatFor(db, existing, supplyDate),
		t,
		existing?.creditFor?.invoiceDate
	);
	// A credit note keeps its client, whatever the form says.
	if (existing?.creditFor && draft) draft.clientId = existing.clientId;
	if (draft && !getClient(db, draft.clientId)) {
		return { ok: false, values, errors: { ...errors, clientId: t.invoices.invalid.client } };
	}
	if (!draft) return { ok: false, values, errors };
	if (mixesSchemes(db, draft, existing)) {
		errors.blocked = [{ text: t.invoices.blockers.mixedSchemes }];
		return { ok: false, values, errors };
	}
	if (!existing) return { ok: true, id: createDraft(db, draft) };

	// The form says which revision of the invoice it shows. Without one that can be read,
	// it counts as a form of an invoice that was changed since.
	const shown = form.get('revision');
	const revision = parseId(typeof shown === 'string' ? shown : null) ?? 0;
	const result = updateInvoice(db, existing.id, draft, { revision });
	if (result.ok) {
		const saved = getInvoice(db, existing.id)!;
		if (saved.status === 'issued') await invoicePdf(db, saved, t);
		return { ok: true, id: existing.id };
	}
	switch (result.reason) {
		case 'other-year':
			errors.invoiceDate = t.invoices.invalid.otherYear(
				existing.number!,
				parseInvoiceNumber(existing.number!)!.year
			);
			break;
		case 'blocked':
			errors.blocked = result.blockers.map((blocker) =>
				explainBlocker(blocker, { ...existing, clientId: draft.clientId }, t)
			);
			break;
		case 'has-credit-note':
			errors.blocked = [{ text: t.invoices.hasCreditNote }];
			break;
		case 'changed-meanwhile':
			errors.blocked = [
				{
					text: t.invoices.changedMeanwhile,
					link: { href: `/invoices/${existing.id}`, label: t.invoices.openAgain }
				}
			];
			break;
		case 'not-found':
			errors.blocked = [{ text: t.error.failed }];
	}
	return { ok: false, values, errors };
}
