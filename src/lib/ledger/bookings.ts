import { pairedTransfers, type TransferSide } from '../bank/transfer.ts';
import { burdenOf, isOwedHere, type Cost } from '../cost.ts';
import { todayInTheNetherlands, type IsoDate } from '../dates.ts';
import { depreciationToDate } from '../depreciation.ts';
import type { Payment } from '../invoice.ts';
import type { Cents } from '../money.ts';
import type { SaleVat, VatGroup } from '../tax/vat.ts';
import { expenseAccount, type AccountId } from './accounts.ts';

/*
  Double-entry bookings, derived from invoices, costs and the bank. Nothing is entered or stored in
  the ledger itself: it is worked out again from its source each time, so changing or
  removing an invoice or a cost changes the bookings with it.
*/

/**
 * One side of a booking. Above zero is debit, below zero is credit. A line on the account
 * 'bank' says with `bank` which bank account of the business it is, once there are any.
 */
export type BookingLine = { account: AccountId; amount: Cents; bank?: number; bankName?: string };

/** A set of lines that add up to zero, on one day. */
export type Booking = {
	date: IsoDate;
	/** The id is that of the invoice, the payment, the cost, the bank line or, for an opening
	    balance, the bank account. */
	source: {
		type: 'opening' | 'invoice' | 'payment' | 'cost' | 'cost-payment' | 'bank' | 'depreciation';
		id: number;
	};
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
	/** Turnover counts on this day; without one, on the invoice date. */
	deliveryDate?: IsoDate;
	total: Cents;
	vat: readonly Pick<VatGroup, 'kind' | 'base' | 'amount'>[];
	/** `bank` is the bank account a payment was seen on. */
	payments: readonly (Payment & { bank?: number })[];
};

/** `byBank`: a movement on the bank pays it, so the bank is booked on that day. */
export type LedgerCost = Omit<Cost, 'receipt'> & { byBank?: boolean };

/**
 * A movement on the bank that books something of its own. A payment of an invoice is not
 * among them: the payment books it.
 */
export type LedgerBankLine = {
	id: number;
	date: IsoDate;
	amount: Cents;
	party: string;
	description: string;
} & (
	| { kind: 'cost' | 'vat' | 'private'; bank?: number }
	/** A transfer from the account `bank` to the account `other`, or the other way. */
	| { kind: 'transfer'; bank: number; other: number }
);

/** The balance of a bank account at the end of a day, as the owner gave it. */
export type LedgerOpening = { date: IsoDate; amount: Cents };

/** A bank account of the business, the first one first. */
export type LedgerBankAccount = {
	id: number;
	opening: LedgerOpening | null;
	/** Set when there are several, to tell them apart in the journal. */
	label?: string;
};

export type LedgerBank = {
	lines?: readonly LedgerBankLine[];
	accounts?: readonly LedgerBankAccount[];
	/** The account that what is on no statement is shown on. */
	main?: number | null;
};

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

const moneyOf = (cost: LedgerCost): AccountId => (cost.paidWith === 'private' ? 'private' : 'bank');

/**
 * What a cost is booked against on its date. An invoice of a supplier, and a cost that a
 * movement on the bank pays, waits for the payment as a debt. A receipt was paid on the spot.
 */
const contraOfCost = (cost: LedgerCost): AccountId =>
	cost.invoice || cost.byBank ? 'payable' : moneyOf(cost);

const onBank = (bank: number | undefined) => (bank === undefined ? {} : { bank });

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
 * The bookings of an issued invoice: the turnover on the delivery date (it belongs to the
 * time of the work, not of the paper), and each payment, on the day it was
 * made. A credit note has the delivery date of its invoice, so it takes the turnover back
 * in the same year. The VAT return has dates of its own.
 *
 * A credit note has amounts below zero, so the same lines come out the other way round.
 * A payment below zero is money paid back, and takes it from the bank again. An invoice
 * that was raised after it was paid stays partly open; one that was lowered or credited
 * leaves the client's account below zero until the money is paid back.
 */
export function invoiceBookings(invoice: LedgerInvoice): Booking[] {
	const head = { reference: invoice.number, party: invoice.clientName };
	const workDate = invoice.deliveryDate || invoice.invoiceDate;
	// The client owes it and the VAT is owed from the invoice on, but the turnover may be of
	// another day: work invoiced before it is done, or a credit note that takes back
	// turnover of before its own date. Until both have happened it waits in between.
	const credit = invoice.total < 0;
	const between =
		workDate > invoice.invoiceDate
			? 'received-in-advance'
			: credit && workDate < invoice.invoiceDate
				? 'to-be-credited'
				: null;
	const sale: BookingLine[] = [{ account: 'receivable', amount: invoice.total }];
	const turnover: BookingLine[] = [];
	for (const group of invoice.vat) {
		const account = REVENUE[group.kind];
		if (between) {
			sale.push({ account: between, amount: 0 - group.base });
			turnover.push({ account: between, amount: group.base }, { account, amount: 0 - group.base });
		} else sale.push({ account, amount: 0 - group.base });
		const vatAccount = SALES_VAT[group.kind];
		if (vatAccount) sale.push({ account: vatAccount, amount: 0 - group.amount });
		else if (group.amount !== 0) {
			throw new RangeError(`A sale of the kind "${group.kind}" charges no VAT: ${group.amount}`);
		}
	}

	const source = { type: 'invoice', id: invoice.id } as const;
	const made = [
		booking({ ...head, date: between ? invoice.invoiceDate : workDate, source }, sale),
		booking({ ...head, date: workDate, source }, turnover)
	];
	for (const payment of invoice.payments) {
		made.push(
			booking({ ...head, date: payment.paidOn, source: { type: 'payment', id: payment.id } }, [
				{ account: 'bank', amount: payment.amount, ...onBank(payment.bank) },
				{ account: 'receivable', amount: 0 - payment.amount }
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
	const head = { reference: cost.description, party: cost.supplier };
	const burden = burdenOf(cost);
	const made = [
		booking({ ...head, date: cost.date, source: { type: 'cost', id: cost.id } }, [
			{
				account: cost.depreciation ? 'fixed-assets' : expenseAccount(cost.category),
				amount: burden
			},
			{ account: 'vat-input', amount: cost.deductibleVat },
			{ account: 'vat-reverse-charge', amount: isOwedHere(cost.vat) ? 0 - cost.vatAmount : 0 },
			{ account: contraOfCost(cost), amount: 0 - cost.total }
		])
	];
	// An invoice the owner marked as paid. A movement on the bank books its own payment.
	const paidOn = cost.invoice?.paidDate;
	if (paidOn && !cost.byBank) {
		made.push(
			booking({ ...head, date: paidOn, source: { type: 'cost-payment', id: cost.id } }, [
				{ account: 'payable', amount: cost.total },
				{ account: moneyOf(cost), amount: 0 - cost.total }
			])
		);
	}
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

const CONTRA = { cost: 'payable', vat: 'vat-settled', private: 'private' } as const;

/**
 * The booking of a movement on the bank: what comes in is debit on the bank. A transfer is
 * no income and no cost. When both statements show it, each side goes by way of money in
 * transit, on its own day. When only one does, the other account is booked along with it.
 */
export function bankBookings(line: LedgerBankLine, paired = false): Booking[] {
	const contra: BookingLine =
		line.kind !== 'transfer'
			? { account: CONTRA[line.kind], amount: 0 - line.amount }
			: paired
				? { account: 'transit', amount: 0 - line.amount }
				: { account: 'bank', amount: 0 - line.amount, bank: line.other };
	const made = booking(
		{
			date: line.date,
			source: { type: 'bank', id: line.id },
			reference: line.description,
			party: line.party
		},
		[{ account: 'bank', amount: line.amount, ...onBank(line.bank) }, contra]
	);
	return made ? [made] : [];
}

/**
 * Says of every line on the bank which account it is, and brings each account to the
 * balance the owner gave for the end of a day. What is booked on it up to that day is part
 * of that balance already, so only the difference is booked.
 *
 * What is on no statement, such as a cost that was only entered, is part of the opening
 * balance of the first account that has one. After that day it stands on the main account.
 * So the total of the books does not depend on which account is the main one.
 */
function settleAccounts(bookings: Booking[], bank: LedgerBank): Booking[] {
	const accounts = bank.accounts ?? [];
	const first = accounts.find((account) => account.opening);
	const main = bank.main ?? accounts[0]?.id;
	for (const { date, lines } of bookings) {
		for (const line of lines) {
			if (line.account !== 'bank' || line.bank !== undefined) continue;
			const part = first && date <= first.opening!.date ? first.id : main;
			if (part !== undefined) line.bank = part;
		}
	}
	const openings: Booking[] = [];
	for (const { id, opening } of accounts) {
		if (!opening) continue;
		let booked = 0;
		for (const { date, lines } of bookings) {
			if (date > opening.date) continue;
			for (const line of lines) if (line.bank === id) booked += line.amount;
		}
		const made = booking(
			{ date: opening.date, source: { type: 'opening', id }, reference: '', party: '' },
			[
				{ account: 'bank', amount: opening.amount - booked, bank: id },
				{ account: 'opening', amount: booked - opening.amount }
			]
		);
		if (made) openings.push(made);
	}
	return openings;
}

/** What is on a bank account at the end of a day. */
export function bankBalance(
	bookings: readonly Booking[],
	account: number,
	to: IsoDate = '9999-12-31'
): Cents {
	let balance = 0;
	for (const { date, lines } of bookings) {
		if (date > to) continue;
		for (const line of lines) if (line.bank === account) balance += line.amount;
	}
	return balance;
}

const ORDER = {
	opening: 0,
	invoice: 1,
	cost: 2,
	payment: 3,
	'cost-payment': 4,
	bank: 5,
	depreciation: 6
} as const;

/** All bookings, the oldest first. Depreciation is worked out up to `today`. */
export function deriveBookings(
	invoices: readonly LedgerInvoice[],
	costs: readonly LedgerCost[],
	today = todayInTheNetherlands(),
	bank: LedgerBank = {}
): Booking[] {
	const lines = bank.lines ?? [];
	const paired = pairedTransfers(
		lines.flatMap((line): TransferSide[] =>
			line.kind === 'transfer' ? [{ ...line, account: line.bank }] : []
		)
	);
	const bookings = [
		...invoices.flatMap(invoiceBookings),
		...costs.flatMap((cost) => costBookings(cost, today)),
		...lines.flatMap((line) => bankBookings(line, paired.has(line.id)))
	];
	bookings.push(...settleAccounts(bookings, bank));
	const names = new Map(bank.accounts?.map((account) => [account.id, account.label]));
	for (const line of bookings.flatMap((one) => one.lines)) {
		const name = line.bank === undefined ? undefined : names.get(line.bank);
		if (name) line.bankName = name;
	}
	return bookings.sort(
		(a, b) =>
			a.date.localeCompare(b.date) ||
			ORDER[a.source.type] - ORDER[b.source.type] ||
			a.source.id - b.source.id
	);
}
