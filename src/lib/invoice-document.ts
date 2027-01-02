import { formatDate } from './dates.ts';
import type { Texts } from './i18n/index.ts';
import { amountOf, type Invoice, type Period } from './invoice.ts';
import { LOGO_SIZE } from './logo.ts';
import { formatMoney } from './money.ts';
import { formatQuantity } from './quantity.ts';
import { isReversed, type InvoiceTotals, type VatGroup } from './tax/vat.ts';
import { formatIban } from './validation.ts';

/**
 * Everything that is printed on an invoice, as text in reading order. The PDF and the
 * preview on screen are both drawn from this, so they always say the same.
 *
 * What an invoice has to state comes from the Belastingdienst (read 23 December 2026):
 * - "Aan welke eisen moeten facturen voldoen voor uw btw-administratie?": names and
 *   addresses of both parties, your VAT identification number and KVK number, the date
 *   of the invoice, a number, what was supplied and how much, the date of supply, the
 *   amount without VAT, the VAT rate and the VAT amount.
 * - "U maakt gebruik van de kleineondernemersregeling": "vermeldt u op de factuur dat u
 *   gebruik maakt van de kleineondernemersregeling. U zet geen btw op de factuur."
 * - "U levert vrijgestelde goederen of diensten": "vermeldt u op de factuur dat een
 *   vrijstelling van toepassing is."
 * - "U maakt gebruik van de verleggingsregeling": "vermeldt u op de factuur: 'btw
 *   verlegd' en het btw-identificatienummer van die afnemer. De vergoeding vermeldt u
 *   per btw-tarief."
 * - "Vereenvoudigde factuur": a change to an invoice states "de verwijzing naar de
 *   oorspronkelijke factuur".
 * https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/zakelijk/btw/administratie_bijhouden/facturen_maken/factuureisen/
 */
export type InvoiceDocument = {
	/** "Factuur" or "Creditfactuur". */
	title: string;
	/** The invoice number, or the word for a draft. */
	number: string;
	draft: boolean;
	seller: { name: string; details: string[] };
	/** The logo above the name, by its number; null without one. */
	logo: number | null;
	/** How large the logo is, as a percentage of the standard size; see `logoBox`. */
	logoSize: number;
	/** The client, one line of the address block each. */
	buyer: string[];
	facts: { label: string; value: string }[];
	/** The headings of the table. Without VAT on the invoice there is no VAT column. */
	columns: {
		description: string;
		quantity: string;
		unitPrice: string;
		vat: string | null;
		amount: string;
	};
	rows: {
		description: string;
		/** Under the description: when a line with a period of its own was delivered. */
		period?: string;
		quantity: string;
		unitPrice: string;
		vat: string;
		amount: string;
	}[];
	totals: { label: string; value: string; strong: boolean }[];
	/** Sentences under the amounts: what the law asks for, your own note, how to pay. */
	remarks: string[];
	fileName: string;
};

/** When a line was delivered, as "Periode: 1 januari t/m 31 maart 2027". */
export function periodText({ from, to }: Period, t: Texts): string {
	const d = t.invoiceDocument;
	const last = formatDate(to, t.locale);
	if (from === to) return d.lineDate(last);
	// Within one year the year is said once.
	const first = formatDate(from, t.locale);
	const year = ` ${from.slice(0, 4)}`;
	const short = from.slice(0, 4) === to.slice(0, 4) && first.endsWith(year);
	return d.linePeriod(short ? first.slice(0, -year.length) : first, last);
}

/**
 * The lines under the table: the subtotal, the VAT per rate and the total. An invoice
 * without VAT only has a total.
 */
export function totalLines(totals: InvoiceTotals, t: Texts): InvoiceDocument['totals'] {
	const d = t.invoiceDocument;
	const money = (cents: number) => formatMoney(cents, t.locale);
	const lines: InvoiceDocument['totals'] = [];
	if (totals.vat.some((group) => group.kind !== 'none')) {
		lines.push({ label: d.subtotal, value: money(totals.subtotal), strong: false });
		const groups = totals.vat.filter((group) => group.rate !== null);
		for (const group of groups) {
			// With one rate the VAT is over the subtotal; with more, each names its amount.
			const alone = groups.length === 1;
			const label = isReversed(group.kind)
				? alone
					? d.reversedLine(group.rate!)
					: d.reversedLineOver(group.rate!, money(group.base))
				: alone
					? d.vatLine(group.rate!)
					: d.vatLineOver(group.rate!, money(group.base));
			lines.push({ label, value: money(group.amount), strong: false });
		}
	}
	lines.push({ label: d.total, value: money(totals.total), strong: true });
	return lines;
}

export function invoiceDocument(invoice: Invoice, t: Texts): InvoiceDocument {
	const d = t.invoiceDocument;
	const money = (cents: number) => formatMoney(cents, t.locale);
	const date = (value: string) => formatDate(value, t.locale);
	const { seller, buyer, totals } = invoice;
	const draft = invoice.number === null;
	const title = invoice.creditFor ? d.creditNote : d.invoice;
	const reversed = invoice.lines.some((line) => isReversed(line.vat));
	const withVat = totals.vat.some((group) => group.kind !== 'none');

	const place = (postcode: string, city: string) => [postcode, city].filter(Boolean).join(' ');
	const filled = (lines: string[]) => lines.filter((line) => line !== '');

	// The day of delivery is always stated, also when it is the day of the invoice: the
	// Belastingdienst lists "de datum waarop de goederen of diensten zijn geleverd, of de
	// datum van een vooruitbetaling" among what an invoice has to say (read 23 December 2026,
	// "Aan welke eisen moeten facturen voldoen voor uw btw-administratie?").
	const facts = [
		{ label: d.number, value: invoice.number ?? d.draft },
		{ label: d.invoiceDate, value: date(invoice.invoiceDate) }
	];
	// With a period on every line, each says itself when it was delivered.
	if (invoice.lines.length === 0 || invoice.lines.some((line) => !line.period)) {
		facts.push({ label: d.deliveryDate, value: date(invoice.deliveryDate) });
	}
	// A credit note is not paid by the client, so it has no day to pay by.
	if (!invoice.creditFor) facts.push({ label: d.dueDate, value: date(invoice.dueDate) });
	if (invoice.reference !== '') facts.push({ label: d.reference, value: invoice.reference });

	const groupOf = new Map(totals.vat.map((group) => [group.kind, group]));
	const vatOfLine = (group: VatGroup | undefined) => {
		if (!group || group.rate === null) return '';
		return isReversed(group.kind) ? d.reversedShort : `${group.rate}%`;
	};

	const remarks: string[] = [];
	if (invoice.creditFor) {
		remarks.push(d.creditFor(invoice.creditFor.number, date(invoice.creditFor.invoiceDate)));
	}
	if (totals.vat.some((group) => group.kind === 'none')) {
		remarks.push(seller.vatScheme === 'kor' ? d.kor : d.exempt);
	}
	if (invoice.note !== '') remarks.push(invoice.note);
	if (!invoice.creditFor && totals.total > 0 && seller.iban !== '') {
		const holder = seller.accountHolder || seller.name;
		// The client types this number over, so it is never broken off at the end of a line.
		const iban = formatIban(seller.iban).replaceAll(' ', '\u00a0');
		remarks.push(
			invoice.number === null
				? d.paymentDraft(money(totals.total), date(invoice.dueDate), iban, holder)
				: d.payment(money(totals.total), date(invoice.dueDate), iban, holder, invoice.number)
		);
	}

	return {
		title,
		number: invoice.number ?? d.draft,
		draft,
		logo: seller.logoId ?? null,
		logoSize: seller.logoSize ?? LOGO_SIZE.standard,
		seller: {
			name: seller.name,
			details: filled([
				seller.address,
				place(seller.postcode, seller.city),
				seller.kvk && d.kvk(seller.kvk),
				seller.vatId && d.vatId(seller.vatId),
				seller.iban && d.iban(formatIban(seller.iban)),
				seller.email,
				seller.phone
			])
		},
		buyer: filled([
			buyer.name,
			buyer.contact && d.attention(buyer.contact),
			buyer.address,
			place(buyer.postcode, buyer.city),
			reversed && buyer.vatId ? d.buyerVatId(buyer.vatId) : ''
		]),
		facts,
		columns: {
			description: d.description,
			quantity: d.quantity,
			unitPrice: d.unitPrice,
			vat: withVat ? d.vat : null,
			amount: d.amount
		},
		rows: invoice.lines.map((line) => ({
			description: line.description,
			...(line.period && { period: periodText(line.period, t) }),
			quantity: formatQuantity(line.quantity, t.locale),
			unitPrice: money(line.unitPrice),
			vat: vatOfLine(groupOf.get(line.vat)),
			amount: money(amountOf(line))
		})),
		totals: totalLines(totals, t),
		remarks,
		fileName: invoice.number === null ? d.draftFileName(title) : d.fileName(title, invoice.number)
	};
}
