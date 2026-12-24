import { COST_CATEGORIES, type CostCategory } from '../cost.ts';
import type { Texts } from '../i18n/index.ts';

/*
  The chart of accounts: the places money can be booked to. It is fixed, and as small as
  invoices and costs need. Their names are in the language files.
*/

export type AccountKind = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

export type ExpenseAccount = `expense-${CostCategory}`;

const FIXED_ACCOUNTS = {
	bank: 'asset',
	// Money on its way between two accounts of the business, both of whose sides are read in.
	transit: 'asset',
	receivable: 'asset',
	// Purchases that are depreciated, at what is left of their cost.
	'fixed-assets': 'asset',
	'vat-input': 'asset',
	// What the owner paid for the business with private money, took out or put in.
	private: 'equity',
	// What was on the business account before Stuiver kept it.
	opening: 'equity',
	// Creditors: invoices of suppliers, and costs that the bank shows as paid, from the day
	// of the cost until the day of the payment.
	payable: 'liability',
	// Invoiced for work that still has to be done.
	'received-in-advance': 'liability',
	// Turnover taken back by a credit note that is dated later than that turnover.
	'to-be-credited': 'liability',
	// VAT paid to the Belastingdienst, less what came back.
	'vat-settled': 'liability',
	'vat-sales-high': 'liability',
	'vat-sales-low': 'liability',
	'vat-reverse-charge': 'liability',
	'revenue-high': 'revenue',
	'revenue-low': 'revenue',
	'revenue-zero': 'revenue',
	'revenue-reversed': 'revenue',
	'revenue-untaxed': 'revenue',
	depreciation: 'expense'
} as const satisfies Record<string, AccountKind>;

export type FixedAccount = keyof typeof FIXED_ACCOUNTS;
export type AccountId = FixedAccount | ExpenseAccount;
export type Account = { id: AccountId; kind: AccountKind };

export const expenseAccount = (category: CostCategory): ExpenseAccount => `expense-${category}`;

/** All accounts, in the order in which they are listed. */
export const ACCOUNTS: readonly Account[] = [
	...(Object.keys(FIXED_ACCOUNTS) as FixedAccount[]).map((id) => ({
		id,
		kind: FIXED_ACCOUNTS[id]
	})),
	// One per cost category, so the year overview can tell them apart.
	...COST_CATEGORIES.map((category) => ({
		id: expenseAccount(category),
		kind: 'expense' as const
	}))
];

/** The name of an account on screen. An expense account is named after its category. */
export function accountName(id: AccountId, t: Texts): string {
	return id.startsWith('expense-')
		? t.costs.categories[id.slice('expense-'.length) as CostCategory]
		: t.ledger.accounts[id as FixedAccount];
}

/** As `accountName`, with the bank account behind it when there are several. */
export const lineName = (line: { account: AccountId; bankName?: string }, t: Texts): string =>
	line.bankName
		? `${accountName(line.account, t)} (${line.bankName})`
		: accountName(line.account, t);
