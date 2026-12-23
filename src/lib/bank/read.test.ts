import { describe, expect, it } from 'vitest';
import { readStatement } from './read.ts';
import { bytes, camt, OWN } from './samples.ts';
import { StatementError } from './statement.ts';

const problemOf = (input: Uint8Array) => {
	try {
		readStatement(input);
	} catch (error) {
		if (error instanceof StatementError) return error.problem;
		throw error;
	}
	return null;
};

const entries = [
	{
		ref: 'A1',
		amount: '121.00',
		way: 'CRDT' as const,
		name: 'Bakkerij Jansen &amp; Zn',
		iban: 'NL02RABO0123456789',
		text: 'Factuur 2026-0001'
	},
	{ amount: '12.5', way: 'DBIT' as const, name: 'KPN', text: 'Abonnement' },
	{ amount: '5.00', way: 'DBIT' as const, status: 'PDNG' }
];

describe('CAMT.053', () => {
	it.each(['02', '08'] as const)('reads version 001.%s', (version) => {
		const statement = readStatement(bytes(camt(entries, { version })));
		expect(statement.format).toBe('camt');
		expect(statement.lines).toEqual([
			{
				iban: OWN,
				date: '2026-04-02',
				amount: 12_100,
				name: 'Bakkerij Jansen & Zn',
				counterIban: 'NL02RABO0123456789',
				description: 'Factuur 2026-0001',
				ref: 'A1'
			},
			// What is pending is left out.
			{
				iban: OWN,
				date: '2026-04-02',
				amount: -1250,
				name: 'KPN',
				counterIban: '',
				description: 'Abonnement',
				ref: ''
			}
		]);
		expect(statement.balances).toEqual([
			{ iban: OWN, date: '2026-04-01', amount: 100_000, moment: 'opening' },
			{ iban: OWN, date: '2026-04-02', amount: 112_100, moment: 'closing' }
		]);
	});

	it('takes an opening balance of the day itself as that of the day before', () => {
		const openingDate = (code: 'OPBD' | 'PRCD', date: string) =>
			readStatement(bytes(camt(entries, { opening: { code, date } }))).balances[0]!.date;
		// The entries are of 2 April.
		expect(openingDate('OPBD', '2026-04-02')).toBe('2026-04-01');
		expect(openingDate('OPBD', '2026-04-01')).toBe('2026-04-01');
		expect(openingDate('OPBD', '2026-03-28')).toBe('2026-03-28');
		expect(openingDate('PRCD', '2026-04-01')).toBe('2026-04-01');
		expect(openingDate('PRCD', '2026-03-31')).toBe('2026-03-31');
	});

	it('does not take the number of an entry within its file as one of the bank', () => {
		const [line] = readStatement(
			bytes(camt([{ amount: '1.00', way: 'CRDT', ntryRef: '1' }]))
		).lines;
		expect(line!.ref).toBe('');
	});

	it('takes apart long tags without values in no time', () => {
		// Many tags just under the limit: 33 seconds and more with a pattern that retries.
		const tag = `<a ${'x'.repeat(3900)}/>`;
		const text = `<Document>${tag.repeat(1300)}</Document>`;
		const started = performance.now();
		expect(problemOf(bytes(text))).toBe('unknown-format');
		expect(performance.now() - started).toBeLessThan(1500);
	});

	it('reads namespace prefixes, a byte order mark and CDATA', () => {
		const text = camt([{ amount: '1.00', way: 'CRDT', text: '<![CDATA[a <b> & c]]>' }])
			.replace(/<(\/?)(?=[A-Z])/g, '<$1ns:')
			.replace('<![CDATA[a <ns:', '<![CDATA[a <');
		const [line] = readStatement(bytes(`\ufeff${text}`)).lines;
		expect(line!.description).toContain('& c');
	});

	it('refuses a document type, so nothing is expanded or fetched', () => {
		const bomb = `<?xml version="1.0"?><!DOCTYPE Document [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;">]>
			<Document><BkToCstmrStmt><Stmt>&b;</Stmt></BkToCstmrStmt></Document>`;
		expect(problemOf(bytes(bomb))).toBe('broken');
		expect(problemOf(bytes('<Document><a>&own;</a></Document>'))).toBe('broken');
	});

	it('refuses what is broken or not a statement', () => {
		const whole = camt(entries);
		expect(problemOf(bytes(whole.slice(0, -40)))).toBe('broken');
		expect(problemOf(bytes(whole.replace('</Ntry>', '</Nope>')))).toBe('broken');
		expect(problemOf(bytes('<a>'.repeat(100_000)))).toBe('broken');
		expect(problemOf(bytes(`<a ${'x'.repeat(1_000_000)}/>`))).toBe('broken');
		expect(problemOf(bytes('<html><body/></html>'))).toBe('unknown-format');
		expect(problemOf(bytes(whole.replaceAll('Ccy="EUR"', 'Ccy="USD"')))).toBe('currency');
		expect(problemOf(bytes(whole.replace('121.00', '1.005')))).toBe('broken');
		expect(
			problemOf(bytes(whole.replace('2026-04-02</Dt></BookgDt>', '2026-02-30</Dt></BookgDt>')))
		).toBe('broken');
		expect(problemOf(new Uint8Array([0x50, 0x4b, 3, 4]))).toBe('zip');
		expect(problemOf(new Uint8Array(6 * 1024 * 1024))).toBe('too-large');
	});
});

const ING_HEAD =
	'"Datum";"Naam / Omschrijving";"Rekening";"Tegenrekening";"Code";"Af Bij";"Bedrag (EUR)";"Mutatiesoort";"Mededelingen";"Saldo na mutatie";"Tag"';

describe('CSV of ING', () => {
	it('reads the file with semicolons and balances, the newest first', () => {
		const text = [
			ING_HEAD,
			`"20260403";"KPN";"${OWN}";"";"IC";"Af";"12,50";"Incasso";"Abonnement; april";"1.108,50";""`,
			`"20260402";"Jansen ""De Bakker""";"${OWN}";"NL02RABO0123456789";"OV";"Bij";"121,00";"Overschrijving";"2026-0001";"1.121,00";""`
		].join('\r\n');
		const statement = readStatement(bytes(text));
		expect(statement.format).toBe('ing');
		expect(statement.lines.map((line) => [line.date, line.amount, line.name])).toEqual([
			['2026-04-03', -1250, 'KPN'],
			['2026-04-02', 12_100, 'Jansen "De Bakker"']
		]);
		expect(statement.lines[0]!.description).toBe('Abonnement; april');
		expect(statement.balances).toEqual([
			{ iban: OWN, date: '2026-04-01', amount: 100_000, moment: 'opening' },
			{ iban: OWN, date: '2026-04-03', amount: 110_850, moment: 'closing' }
		]);
	});

	it('reads the file with commas and without balances', () => {
		const text = `"Datum","Naam / Omschrijving","Rekening","Tegenrekening","Code","Af Bij","Bedrag (EUR)","MutatieSoort","Mededelingen"
"20260425","Bakkerij","${OWN}","","OV","Bij","2.150,00","Overschrijving","Salaris"`;
		const statement = readStatement(bytes(text));
		expect(statement.lines).toMatchObject([{ date: '2026-04-25', amount: 215_000 }]);
		expect(statement.balances).toEqual([]);
	});
});

describe('CSV of Rabobank', () => {
	const head =
		'"IBAN/BBAN","Munt","BIC","Volgnr","Datum","Rentedatum","Bedrag","Saldo na trn","Tegenrekening IBAN/BBAN","Naam tegenpartij","Naam initiërende partij","Betalingskenmerk","Omschrijving-1","Omschrijving-2","Omschrijving-3"';
	const row = (seq: string, amount: string, after: string, name: string) =>
		`"${OWN}","EUR","RABONL2U","${seq}","2026-04-02","2026-04-02","${amount}","${after}","","${name}","","","Factuur 2026-","0001",""`;

	it('reads a file in the Windows alphabet, the oldest first', () => {
		const text = [
			head,
			row('000000000000000001', '+121,00', '+1121,00', 'Café Jansen'),
			row('000000000000000002', '-21,00', '+1100,00', 'KPN')
		].join('\n');
		const latin1 = new Uint8Array(Buffer.from(text, 'latin1'));
		const statement = readStatement(latin1);
		expect(statement.format).toBe('rabo');
		expect(statement.lines[0]).toMatchObject({
			name: 'Café Jansen',
			amount: 12_100,
			description: 'Factuur 2026-0001',
			ref: '000000000000000001'
		});
		expect(statement.balances.map((balance) => balance.amount)).toEqual([100_000, 110_000]);
	});

	it('refuses other currencies, other layouts and unfinished files', () => {
		const good = `${head}\n${row('1', '+1,00', '+1,00', 'A')}`;
		expect(problemOf(bytes(good.replace('"EUR"', '"USD"')))).toBe('currency');
		expect(problemOf(bytes(good.replace('+1,00', '1.00')))).toBe('broken');
		expect(problemOf(bytes(good.slice(0, -1)))).toBe('broken');
		expect(problemOf(bytes('Datum;Bedrag\n1;2'))).toBe('unknown-format');
		expect(problemOf(bytes(''))).toBe('unknown-format');
	});
});
