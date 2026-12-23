import { isIsoDate, type IsoDate } from '../dates.ts';
import type { Cents } from '../money.ts';

/*
  What Stuiver reads from a file that was downloaded at a bank. Nothing here is trusted:
  every field is checked and cut to a sensible length.
*/

export type StatementFormat = 'camt' | 'ing' | 'rabo';

/** One movement on an account. Above zero: money came in. */
export type StatementLine = {
	iban: string;
	date: IsoDate;
	amount: Cents;
	/** The other side: who paid, or who was paid. */
	name: string;
	counterIban: string;
	description: string;
	/** What the bank calls this movement, the same in every download; '' when it says nothing. */
	ref: string;
};

/** How an account stood at the end of a day, according to the bank. */
export type StatementBalance = {
	iban: string;
	date: IsoDate;
	amount: Cents;
	moment: 'opening' | 'closing';
};

export type Statement = {
	format: StatementFormat;
	lines: StatementLine[];
	balances: StatementBalance[];
};

export type StatementProblem =
	'unknown-format' | 'zip' | 'too-large' | 'too-many-lines' | 'currency' | 'broken';

export class StatementError extends Error {
	readonly problem: StatementProblem;
	constructor(problem: StatementProblem, detail = '') {
		super(detail ? `${problem}: ${detail}` : problem);
		this.name = 'StatementError';
		this.problem = problem;
	}
}

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_LINES_PER_FILE = 5000;
/** A hundred million euros: more than that is a broken file. */
const MAX_AMOUNT = 10_000_000_000;

export const clean = (text: string, length: number) =>
	text
		.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, length);

export const cleanIban = (text: string) =>
	clean(text, 60).replace(/ /g, '').toUpperCase().slice(0, 34);

export function requireDate(text: string): IsoDate {
	if (!isIsoDate(text)) throw new StatementError('broken', 'date');
	return text;
}

export function requireAmount(cents: number): Cents {
	if (!Number.isSafeInteger(cents) || Math.abs(cents) > MAX_AMOUNT) {
		throw new StatementError('broken', 'amount');
	}
	return cents;
}

/** Banks write UTF-8, older CSV exports the Windows alphabet. */
export function decodeText(bytes: Uint8Array): string {
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		return new TextDecoder('windows-1252').decode(bytes);
	}
}
