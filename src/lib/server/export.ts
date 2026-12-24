import { yearOf } from '../dates.ts';
import { journalCsv } from '../ledger/journal.ts';
import { readBookings } from './ledger.ts';
import type Database from 'better-sqlite3';
import { toCsv, type CsvCell } from '../csv.ts';
import { baseOf, isOwed, type Cost } from '../cost.ts';
import { formatDateInput, type IsoDate } from '../dates.ts';
import type { Texts } from '../i18n/index.ts';
import type { Invoice } from '../invoice.ts';
import type { SaleVat } from '../tax/vat.ts';
import { getReceipt, listCosts } from './costs.ts';
import { earlierInvoicePdf, invoicePdf } from './invoice-files.ts';
import { earlierPdfs, getInvoice } from './invoices.ts';
import type { ZipEntry } from './zip.ts';

/*
  The bookkeeping of one calendar year, to take elsewhere: a CSV file of the invoices and
  one of the costs, and the files that belong to them. A year goes by the date of the
  invoice or the receipt. Drafts are not part of the bookkeeping and are left out.
*/

/** The years that have an issued invoice or a cost, the latest first. */
export function exportYears(db: Database.Database): number[] {
	const years = db
		.prepare(
			`SELECT CAST(substr(invoice_date, 1, 4) AS INTEGER) AS year FROM invoice
			 WHERE status = 'issued'
			 UNION SELECT CAST(substr(cost_date, 1, 4) AS INTEGER) FROM cost
			 -- Work delivered in a year before its invoice is in the journal of that year.
			 UNION SELECT CAST(substr(delivery_date, 1, 4) AS INTEGER) FROM invoice
			 WHERE status = 'issued' AND delivery_date <> ''`
		)
		.pluck()
		.all() as number[];
	// So is work in any year that the period of a line runs through.
	const periods = db
		.prepare(
			`SELECT CAST(substr(l.period_from, 1, 4) AS INTEGER) AS first,
				CAST(substr(l.period_to, 1, 4) AS INTEGER) AS last
			 FROM invoice_line l JOIN invoice i ON i.id = l.invoice_id
			 WHERE i.status = 'issued' AND l.period_from <> ''`
		)
		.all() as { first: number; last: number }[];
	for (const { first, last } of periods) {
		for (let year = first; year <= last; year++) years.push(year);
	}
	return [...new Set(years)].sort((a, b) => b - a);
}

const range = (year: number): [string, string] => [`${year}-01-01`, `${year}-12-31`];

function issuedInvoices(db: Database.Database, year: number): Invoice[] {
	const ids = db
		.prepare(
			`SELECT id FROM invoice WHERE status = 'issued' AND invoice_date BETWEEN ? AND ?
			 ORDER BY number_sequence`
		)
		.pluck()
		.all(...range(year)) as number[];
	return ids.map((id) => getInvoice(db, id)!);
}

const costsOf = (db: Database.Database, year: number): Cost[] => {
	const [from, to] = range(year);
	return listCosts(db)
		.filter((cost) => cost.date >= from && cost.date <= to)
		.reverse();
};

const day = (date: IsoDate | null) => (date ? formatDateInput(date) : null);
const money = (cents: number) => ({ cents });

export function invoicesCsv(db: Database.Database, year: number, t: Texts): string {
	const c = t.dataExport.invoiceColumns;
	const header = [
		c.number,
		c.kind,
		c.date,
		c.deliveryDate,
		c.dueDate,
		c.client,
		c.clientVatId,
		c.reference,
		c.baseHigh,
		c.vatHigh,
		c.baseLow,
		c.vatLow,
		c.baseZero,
		c.baseReversed,
		c.baseNone,
		c.subtotal,
		c.vat,
		c.total,
		c.paidOn,
		c.paidAmount,
		c.related
	];
	const rows = issuedInvoices(db, year).map((invoice): CsvCell[] => {
		const sum = (part: 'base' | 'amount', ...kinds: SaleVat[]) =>
			money(
				invoice.totals.vat
					.filter((group) => kinds.includes(group.kind))
					.reduce((total, group) => total + group[part], 0)
			);
		const related = invoice.creditFor?.number ?? invoice.creditedBy?.number ?? null;
		return [
			invoice.number,
			invoice.creditFor ? t.invoiceDocument.creditNote : t.invoiceDocument.invoice,
			day(invoice.invoiceDate),
			day(invoice.deliveryDate),
			day(invoice.dueDate),
			invoice.buyer.name,
			invoice.buyer.vatId,
			invoice.reference,
			sum('base', 'high'),
			sum('amount', 'high'),
			sum('base', 'low'),
			sum('amount', 'low'),
			sum('base', 'zero'),
			sum('base', 'reverse-high', 'reverse-low'),
			sum('base', 'none'),
			money(invoice.totals.subtotal),
			money(invoice.totals.vatTotal),
			money(invoice.totals.total),
			// The date of the last payment, and all that was received less what went back.
			day(invoice.payments.at(-1)?.paidOn ?? null),
			invoice.payments.length > 0
				? money(invoice.payments.reduce((paid, payment) => paid + payment.amount, 0))
				: null,
			related
		];
	});
	return toCsv([header, ...rows]);
}

const EXTENSIONS = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
	'application/pdf': 'pdf'
} as const;

/**
 * Where the receipt of a cost goes in the ZIP file: "bonnen/2027-03-14 Bruna (12).pdf".
 * The name it was uploaded with says little ("IMG_0012.jpg"), and two may be the same.
 */
function receiptPath(cost: Cost, t: Texts): string | null {
	if (!cost.receipt) return null;
	const supplier = cost.supplier
		.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 60);
	return `${t.dataExport.receiptFolder}/${cost.date} ${supplier} (${cost.id}).${EXTENSIONS[cost.receipt.type]}`;
}

export function costsCsv(db: Database.Database, year: number, t: Texts): string {
	const c = t.dataExport.costColumns;
	const header = [
		c.date,
		c.supplier,
		c.description,
		c.category,
		c.vatKind,
		c.total,
		c.base,
		c.vat,
		c.deductibleVat,
		c.paidWith,
		c.usefulYears,
		c.residualValue,
		c.receipt,
		c.kind,
		c.invoiceNumber,
		c.dueDate,
		c.paidDate
	];
	const rows = costsOf(db, year).map((cost): CsvCell[] => [
		day(cost.date),
		cost.supplier,
		cost.description,
		t.costs.categories[cost.category],
		t.dataExport.vatKinds[cost.vat],
		money(cost.total),
		money(baseOf(cost)),
		money(cost.vatAmount),
		money(cost.deductibleVat),
		isOwed(cost) ? null : t.costs.paidWithChoices[cost.paidWith],
		cost.depreciation ? String(cost.depreciation.years) : null,
		cost.depreciation ? money(cost.depreciation.residualValue) : null,
		receiptPath(cost, t),
		t.costs.kinds[cost.invoice ? 'invoice' : 'receipt'],
		cost.invoice?.number || null,
		cost.invoice ? day(cost.invoice.dueDate) : null,
		cost.invoice?.paidDate ? day(cost.invoice.paidDate) : null
	]);
	return toCsv([header, ...rows]);
}

/**
 * Everything of a year, one file after another: both CSV files, the PDF of every invoice
 * with the versions from before a change, and every receipt.
 *
 * An invoice whose PDF was never asked for gets it drawn, and kept, here: the same as when
 * it is viewed for the first time.
 */
export async function* yearFiles(
	db: Database.Database,
	year: number,
	t: Texts
): AsyncGenerator<ZipEntry> {
	const names = t.dataExport.fileNames;
	yield { name: names.invoices(year), content: Buffer.from(invoicesCsv(db, year, t)) };
	yield { name: names.costs(year), content: Buffer.from(costsCsv(db, year, t)) };
	// All that was booked: the bank and depreciation are in no other file.
	const booked = readBookings(db).filter((booking) => yearOf(booking.date) === year);
	yield { name: names.journal(year), content: Buffer.from(journalCsv(booked, t)) };

	for (const invoice of issuedInvoices(db, year)) {
		const folder = t.dataExport.invoiceFolder;
		const current = await invoicePdf(db, invoice, t);
		yield { name: `${folder}/${current.fileName}`, content: current.pdf };
		// The oldest first, so that the first version is number 1.
		const revisions = earlierPdfs(db, invoice.id).reverse();
		for (const [index, { revision }] of revisions.entries()) {
			const earlier = earlierInvoicePdf(db, invoice, revision, t);
			if (!earlier) continue;
			const name = earlier.fileName.replace(/\)\.pdf$/, ` ${index + 1}).pdf`);
			yield { name: `${folder}/${name}`, content: earlier.pdf };
		}
	}

	for (const cost of costsOf(db, year)) {
		const path = receiptPath(cost, t);
		const receipt = path ? getReceipt(db, cost.id) : undefined;
		if (path && receipt) yield { name: path, content: receipt.content };
	}
}
