import { addDays } from '../dates.ts';
import {
	clean,
	cleanIban,
	MAX_LINES_PER_FILE,
	requireAmount,
	requireDate,
	StatementError,
	type Statement,
	type StatementBalance,
	type StatementLine
} from './statement.ts';

/*
  The CSV exports of ING (payment account) and Rabobank. Columns are found by their names,
  so an added or moved column does no harm.
*/

const MAX_COLUMNS = 60;

/** Rows of fields, quoted as in RFC 4180. */
export function readRows(text: string, delimiter: ',' | ';'): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let quoted = false;
	const endField = () => {
		row.push(field);
		field = '';
		if (row.length > MAX_COLUMNS) throw new StatementError('broken', 'columns');
	};
	const endRow = () => {
		endField();
		if (row.some((value) => value !== '')) rows.push(row);
		row = [];
		if (rows.length > MAX_LINES_PER_FILE + 1) throw new StatementError('too-many-lines');
	};
	for (let at = 0; at < text.length; at++) {
		const sign = text[at]!;
		if (quoted) {
			if (sign !== '"') field += sign;
			else if (text[at + 1] === '"') {
				field += '"';
				at++;
			} else quoted = false;
		} else if (sign === '"' && field === '') quoted = true;
		else if (sign === delimiter) endField();
		else if (sign === '\n') endRow();
		else if (sign !== '\r') field += sign;
	}
	if (quoted) throw new StatementError('broken', 'quote');
	endRow();
	return rows;
}

/** "1.234,56", "+650,00" or "-98,00" in cents. */
function amountOf(text: string): number {
	const match = /^([+-]?)(\d{1,3}(?:\.\d{3})*|\d{1,11}),(\d{2})$/.exec(text.trim());
	if (!match) throw new StatementError('broken', 'amount');
	const cents = requireAmount(Number(match[2]!.replaceAll('.', '')) * 100 + Number(match[3]));
	return match[1] === '-' ? -cents : cents;
}

type Column = (row: string[]) => string;

function columns(header: string[]) {
	const names = header.map((name) => name.trim().toLowerCase());
	const find = (...options: string[]) => names.findIndex((name) => options.includes(name));
	const has = (...options: string[]) => find(...options.map((o) => o.toLowerCase())) >= 0;
	const column = (...options: string[]): Column => {
		const at = find(...options.map((o) => o.toLowerCase()));
		return (row) => (at < 0 ? '' : (row[at] ?? '').trim());
	};
	const required = (...options: string[]) => {
		if (!has(...options)) throw new StatementError('unknown-format');
		return column(...options);
	};
	return { has, column, required };
}

export function parseCsvStatement(text: string): Statement {
	const content = text.replace(/^\ufeff/, '');
	const first = content.split('\n', 1)[0]!;
	const delimiter = first.split(';').length > first.split(',').length ? ';' : ',';
	const [header, ...rows] = readRows(content, delimiter);
	if (!header) throw new StatementError('unknown-format');
	const c = columns(header);
	if (c.has('IBAN/BBAN') && c.has('Volgnr', 'Seq No')) return rabobank(c, rows);
	if (c.has('Af Bij', 'Debit/credit')) return ing(c, rows);
	throw new StatementError('unknown-format');
}

function ing(c: ReturnType<typeof columns>, rows: string[][]): Statement {
	const date = c.required('Datum', 'Date');
	const name = c.required('Naam / Omschrijving', 'Name / Description');
	const account = c.required('Rekening', 'Account');
	const counter = c.column('Tegenrekening', 'Counterparty');
	const direction = c.required('Af Bij', 'Debit/credit');
	const amount = c.required('Bedrag (EUR)', 'Amount (EUR)');
	const message = c.column('Mededelingen', 'Notifications');
	const balance = c.column('Saldo na mutatie', 'Resulting balance');

	const result: Statement = { format: 'ing', lines: [], balances: [] };
	const after: StatementBalance[] = [];
	for (const row of rows) {
		const way = direction(row).toLowerCase();
		const sign = way === 'bij' || way === 'credit' ? 1 : way === 'af' || way === 'debit' ? -1 : 0;
		if (!sign) throw new StatementError('broken', 'direction');
		const cents = amountOf(amount(row));
		if (cents < 0) throw new StatementError('broken', 'amount');
		if (cents === 0) continue;
		// "20260903" or "03-09-2026".
		const day = date(row)
			.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3')
			.replace(/^(\d{2})-(\d{2})-(\d{4})$/, '$3-$2-$1');
		const line: StatementLine = {
			iban: cleanIban(account(row)),
			date: requireDate(day),
			amount: sign * cents,
			name: clean(name(row), 140),
			counterIban: cleanIban(counter(row)),
			description: clean(message(row), 500),
			ref: ''
		};
		if (!line.iban) throw new StatementError('broken', 'no account');
		result.lines.push(line);
		if (balance(row)) {
			after.push({
				iban: line.iban,
				date: line.date,
				amount: amountOf(balance(row)),
				moment: 'closing'
			});
		}
	}
	result.balances = balancesOf(result.lines, after);
	return result;
}

function rabobank(c: ReturnType<typeof columns>, rows: string[][]): Statement {
	const account = c.required('IBAN/BBAN');
	const currency = c.required('Munt', 'Ccy');
	const sequence = c.required('Volgnr', 'Seq No');
	const date = c.required('Datum', 'Date');
	const amount = c.required('Bedrag', 'Amount');
	const balance = c.column('Saldo na trn', 'Bal After Bkng');
	const counter = c.column('Tegenrekening IBAN/BBAN', 'Counterpty IBAN/BBAN');
	const name = c.column('Naam tegenpartij', 'Name Counterpty');
	const code = c.column('Betalingskenmerk', 'Payment Reference');
	const texts = [1, 2, 3].map((n) => c.column(`Omschrijving-${n}`, `Description-${n}`));

	const result: Statement = { format: 'rabo', lines: [], balances: [] };
	const after: StatementBalance[] = [];
	for (const row of rows) {
		if (currency(row) !== 'EUR') throw new StatementError('currency');
		const cents = amountOf(amount(row));
		if (cents === 0) continue;
		const line: StatementLine = {
			iban: cleanIban(account(row)),
			date: requireDate(date(row)),
			amount: cents,
			name: clean(name(row), 140),
			counterIban: cleanIban(counter(row)),
			// The description is split over columns, in the middle of words as well.
			description: clean([code(row), texts.map((text) => text(row)).join('')].join(' '), 500),
			ref: clean(sequence(row), 100)
		};
		if (!line.iban) throw new StatementError('broken', 'no account');
		result.lines.push(line);
		if (balance(row)) {
			after.push({
				iban: line.iban,
				date: line.date,
				amount: amountOf(balance(row)),
				moment: 'closing'
			});
		}
	}
	result.balances = balancesOf(result.lines, after);
	return result;
}

/**
 * From the balance after every movement: how each account stood before the first day in
 * the file and at the end of the last one. ING lists the newest first and Rabobank the
 * oldest, so the order is worked out from the amounts.
 */
function balancesOf(
	lines: readonly StatementLine[],
	after: readonly StatementBalance[]
): StatementBalance[] {
	if (after.length !== lines.length) return [];
	const result: StatementBalance[] = [];
	for (const iban of new Set(lines.map((line) => line.iban))) {
		const moves = lines.flatMap((line, at) =>
			line.iban === iban ? [{ ...line, after: after[at]!.amount }] : []
		);
		const days = moves.map((move) => move.date).sort();
		const [first, last] = [days[0]!, days.at(-1)!];
		/** The one balance of a day that nothing else follows from, or starts from. */
		const end = (day: string, values: (move: (typeof moves)[number]) => [number, number]) => {
			const left = new Map<number, number>();
			for (const move of moves.filter((one) => one.date === day)) {
				const [mine, other] = values(move);
				left.set(mine, (left.get(mine) ?? 0) + 1);
				left.set(other, (left.get(other) ?? 0) - 1);
			}
			const open = [...left].filter(([, count]) => count > 0);
			return open.length === 1 ? open[0]![0] : null;
		};
		const opening = end(first, (move) => [move.after - move.amount, move.after]);
		const closing = end(last, (move) => [move.after, move.after - move.amount]);
		if (opening !== null) {
			result.push({ iban, date: addDays(first, -1), amount: opening, moment: 'opening' });
		}
		if (closing !== null) result.push({ iban, date: last, amount: closing, moment: 'closing' });
	}
	return result;
}
