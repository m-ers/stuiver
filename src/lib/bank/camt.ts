import { addDays } from '../dates.ts';
import {
	clean,
	cleanIban,
	MAX_LINES_PER_FILE,
	requireAmount,
	requireDate,
	StatementError,
	type Statement,
	type StatementLine
} from './statement.ts';
import { all, parseXml, textAt, type XmlElement } from './xml.ts';

/*
  CAMT.053, the ISO 20022 statement that Dutch banks offer. Versions 001.02 and 001.08 are
  read; they differ in where the status and the names of the parties stand.
*/

/** An amount with a point, in euros, as cents. The direction is told apart from it. */
function amountOf(element: XmlElement): number {
	const amount = element.children.find((child) => child.name === 'Amt');
	if (!amount) throw new StatementError('broken', 'no amount');
	if (amount.attributes.Ccy !== 'EUR') throw new StatementError('currency');
	const match = /^(\d{1,11})(?:\.(\d{0,2})0*)?$/.exec(amount.text.trim());
	if (!match) throw new StatementError('broken', 'amount');
	const cents = requireAmount(Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')));
	const direction = textAt(element, 'CdtDbtInd');
	if (direction !== 'CRDT' && direction !== 'DBIT') throw new StatementError('broken', 'direction');
	return direction === 'CRDT' ? cents : -cents;
}

const dayOf = (element: XmlElement, name: string) =>
	(textAt(element, name, 'Dt') || textAt(element, name, 'DtTm')).slice(0, 10);

const unique = (values: string[]) => [...new Set(values.filter((value) => value !== ''))];

/** The name and account of the other side. */
function counterparty(details: XmlElement[], incoming: boolean) {
	const side = (role: 'Dbtr' | 'Cdtr') => ({
		names: unique(
			details.map(
				(one) => textAt(one, 'RltdPties', role, 'Nm') || textAt(one, 'RltdPties', role, 'Pty', 'Nm')
			)
		),
		ibans: unique(details.map((one) => textAt(one, 'RltdPties', `${role}Acct`, 'Id', 'IBAN')))
	});
	const expected = side(incoming ? 'Dbtr' : 'Cdtr');
	// A reversed direct debit names the parties the other way round.
	const found =
		expected.names.length + expected.ibans.length ? expected : side(incoming ? 'Cdtr' : 'Dbtr');
	return {
		name: found.names.join(', '),
		counterIban: found.ibans.length === 1 ? found.ibans[0]! : ''
	};
}

function lineOf(entry: XmlElement, iban: string): StatementLine {
	const amount = amountOf(entry);
	const details = all(entry, 'NtryDtls', 'TxDtls');
	const { name, counterIban } = counterparty(details, amount > 0);
	const remittance = unique(
		details.flatMap((one) => [
			...all(one, 'RmtInf', 'Ustrd').map((text) => text.text.trim()),
			...all(one, 'RmtInf', 'Strd', 'CdtrRefInf', 'Ref').map((text) => text.text.trim())
		])
	);
	const extra = unique([
		...details.map((one) => textAt(one, 'AddtlTxInf')),
		textAt(entry, 'AddtlNtryInf')
	]);
	// Not NtryRef: that may only number the entries of this one file.
	const ref =
		textAt(entry, 'AcctSvcrRef') ||
		(details.length === 1 ? textAt(details[0]!, 'Refs', 'AcctSvcrRef') : '');
	return {
		iban,
		date: requireDate(dayOf(entry, 'BookgDt') || dayOf(entry, 'ValDt')),
		amount,
		name: clean(name, 140),
		counterIban: cleanIban(counterIban),
		description: clean((remittance.length ? remittance : extra).join(' '), 500),
		ref: ref === 'NOTPROVIDED' ? '' : clean(ref, 100)
	};
}

export function parseCamt(text: string): Statement {
	const document = parseXml(text);
	const statements = all(document, 'BkToCstmrStmt', 'Stmt');
	if (document.name !== 'Document' || statements.length === 0) {
		throw new StatementError('unknown-format');
	}
	const result: Statement = { format: 'camt', lines: [], balances: [] };
	for (const statement of statements) {
		const iban = cleanIban(textAt(statement, 'Acct', 'Id', 'IBAN'));
		if (!iban) throw new StatementError('broken', 'no account');
		const before = result.lines.length;
		for (const entry of all(statement, 'Ntry')) {
			// Only what is booked: a pending entry may still change or vanish.
			const status = textAt(entry, 'Sts', 'Cd') || textAt(entry, 'Sts');
			if (status !== 'BOOK' || /^0+(\.0*)?$/.test(textAt(entry, 'Amt'))) continue;
			if (result.lines.length >= MAX_LINES_PER_FILE) throw new StatementError('too-many-lines');
			result.lines.push(lineOf(entry, iban));
		}
		const first = result.lines
			.slice(before)
			.map((line) => line.date)
			.sort()[0];
		for (const balance of all(statement, 'Bal')) {
			const code = textAt(balance, 'Tp', 'CdOrPrtry', 'Cd');
			// PRCD is the closing balance of the statement before: the same as an opening one.
			const moment =
				code === 'CLBD' ? 'closing' : code === 'OPBD' || code === 'PRCD' ? 'opening' : null;
			if (!moment) continue;
			let date = requireDate(dayOf(balance, 'Dt'));
			// An opening balance (OPBD) is that of before the movements of its day, so it
			// stood at the end of the day before. PRCD is dated at the end of its own day.
			if (code === 'OPBD' && first && first <= date) date = addDays(first, -1);
			result.balances.push({
				iban,
				date,
				amount: amountOf(balance),
				moment
			});
		}
	}
	return result;
}
