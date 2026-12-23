import { burdenOf, isOwedHere, type Cost } from '../cost.ts';
import { todayInTheNetherlands, type IsoDate } from '../dates.ts';
import { depreciationToDate } from '../depreciation.ts';
import type { Cents } from '../money.ts';
import type { SaleVat, VatGroup } from '../tax/vat.ts';
import { expenseAccount, type AccountId } from './accounts.ts';

/*
  Double-entry bookings, derived from invoices and costs. Nothing is entered or stored in
  the ledger itself: it is worked out again from its source each time, so changing or
  removing an invoice or a cost changes the bookings with it.
*/

/** One side of a booking. Above zero is debit, below zero is credit. */
export type BookingLine = { account: AccountId; amount: Cents };

/** A set of lines that add up to zero, on one day. */
export type Booking = {
	date: IsoDate;
	source: { type: 'invoice' | 'payment' | 'cost' | 'depreciation'; id: number };
	/** The invoice number, or what the cost says it was for. */
	reference: string;
	/** The client or the supplier. */
	party: string;
	lines: BookingLine[];
};

/** What the ledger needs to know of an issued invoice or credit note. */
export type LedgerInvoice = {
	id: number;
	number: string;
	clientName: string;
	invoiceDate: IsoDate;
	total: Cents;
	vat: readonly Pick<VatGroup, 'kind' | 'base' | 'amount'>[];
	paidOn: IsoDate | null;
	paidAmount: Cents;
};

export type LedgerCost = Omit<Cost, 'receipt'>;

const REVENUE: Record<SaleVat, AccountId> = {
	high: 'revenue-high',
	low: 'revenue-low',
	zero: 'revenue-zero',
	'reverse-high': 'revenue-reversed',
	'reverse-low': 'revenue-reversed',
	none: 'revenue-untaxed'
};

/** The account for the VAT that is charged. The other kinds charge none. */
const SALES_VAT: Partial<Record<SaleVat, AccountId>> = {
	high: 'vat-sales-high',
	low: 'vat-sales-low'
};

/**
 * Where the money for a cost came from. Costs have no payment date of their own, so a cost
 * is taken to be paid on its date.
 */
function paymentOfCost(cost: LedgerCost): { date: IsoDate; account: AccountId } {
	return { date: cost.date, account: cost.paidWith === 'private' ? 'private' : 'bank' };
}

/**
 * Makes a booking of lines, leaving out those of nothing. Gives null when nothing is
 * left, and throws when the lines do not balance: that would be a fault in the source.
 */
function booking(head: Omit<Booking, 'lines'>, lines: readonly BookingLine[]): Booking | null {
	let sum = 0;
	for (const { amount } of lines) {
		if (!Number.isSafeInteger(amount)) throw new RangeError(`Amounts are whole cents: ${amount}`);
		sum += amount;
	}
	if (sum !== 0) {
		throw new RangeError(`The ${head.source.type} ${head.source.id} does not balance: ${sum}`);
	}
	const used = lines.filter((line) => line.amount !== 0);
	return used.length > 0 ? { ...head, lines: used } : null;
}

/**
 * The bookings of an issued invoice: what was charged, on the invoice date, and what was
 * paid, on the day it was paid.
 *
 * A credit note has amounts below zero, so the same lines come out the other way round.
 * What was paid is what was recorded then. An invoice that was raised afterwards stays
 * partly open; one that was lowered or credited afterwards leaves the client's account
 * below zero, which is money to be paid back.
 */
export function invoiceBookings(invoice: LedgerInvoice): Booking[] {
	const head = { reference: invoice.number, party: invoice.clientName };
	const sale: BookingLine[] = [{ account: 'receivable', amount: invoice.total }];
	for (const group of invoice.vat) {
		sale.push({ account: REVENUE[group.kind], amount: 0 - group.base });
		const vatAccount = SALES_VAT[group.kind];
		if (vatAccount) sale.push({ account: vatAccount, amount: 0 - group.amount });
		else if (group.amount !== 0) {
			throw new RangeError(`A sale of the kind "${group.kind}" charges no VAT: ${group.amount}`);
		}
	}

	const made = [
		booking(
			{ ...head, date: invoice.invoiceDate, source: { type: 'invoice', id: invoice.id } },
			sale
		)
	];
	if (invoice.paidOn !== null) {
		made.push(
			booking({ ...head, date: invoice.paidOn, source: { type: 'payment', id: invoice.id } }, [
				{ account: 'bank', amount: invoice.paidAmount },
				{ account: 'receivable', amount: 0 - invoice.paidAmount }
			])
		);
	}
	return made.filter((one) => one !== null);
}

/**
 * The bookings of a cost. The expense is what the business bears itself, so VAT that cannot
 * be deducted is part of it. VAT that the supplier did not charge ("btw verlegd", or a
 * business abroad) is owed by the business, next to what it paid the supplier. A refund
 * has amounts below zero and comes out the other way round.
 *
 * A purchase that is depreciated goes to the assets in place of an expense, and from there
 * to the expenses year by year: see `depreciationToDate` for how far that is on `today`.
 * The source of such a booking is the cost.
 */
export function costBookings(cost: LedgerCost, today = todayInTheNetherlands()): Booking[] {
	const paid = paymentOfCost(cost);
	const head = { reference: cost.description, party: cost.supplier };
	const burden = burdenOf(cost);
	const made = [
		booking({ ...head, date: paid.date, source: { type: 'cost', id: cost.id } }, [
			{
				account: cost.depreciation ? 'fixed-assets' : expenseAccount(cost.category),
				amount: burden
			},
			{ account: 'vat-input', amount: cost.deductibleVat },
			{ account: 'vat-reverse-charge', amount: isOwedHere(cost.vat) ? 0 - cost.vatAmount : 0 },
			{ account: paid.account, amount: 0 - cost.total }
		])
	];
	if (cost.depreciation) {
		const asset = { ...cost.depreciation, date: cost.date, cost: burden };
		for (const { date, amount } of depreciationToDate(asset, today)) {
			made.push(
				booking({ ...head, date, source: { type: 'depreciation', id: cost.id } }, [
					{ account: 'depreciation', amount },
					{ account: 'fixed-assets', amount: 0 - amount }
				])
			);
		}
	}
	return made.filter((one) => one !== null);
}

const ORDER = { invoice: 0, cost: 1, payment: 2, depreciation: 3 } as const;

/** All bookings, the oldest first. Depreciation is worked out up to `today`. */
export function deriveBookings(
	invoices: readonly LedgerInvoice[],
	costs: readonly LedgerCost[],
	today = todayInTheNetherlands()
): Booking[] {
	return [
		...invoices.flatMap(invoiceBookings),
		...costs.flatMap((cost) => costBookings(cost, today))
	].sort(
		(a, b) =>
			a.date.localeCompare(b.date) ||
			ORDER[a.source.type] - ORDER[b.source.type] ||
			a.source.id - b.source.id
	);
}
