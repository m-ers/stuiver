import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CostDetails } from '../cost.ts';
import { nl } from '../i18n/nl.ts';
import { createClient } from './clients.ts';
import { saveCompany } from './company.ts';
import { createCost } from './costs.ts';
import { openDatabase } from './db.ts';
import { costsCsv, exportYears, invoicesCsv, yearFiles } from './export.ts';
import { invoicePdf } from './invoice-files.ts';
import { createDraft, getInvoice, issueInvoice, updateInvoice } from './invoices.ts';
import { zipChunks, type ZipEntry } from './zip.ts';

const company = {
	name: 'Voorbeeld Advies',
	address: 'Dorpsstraat 12',
	postcode: '1234 AB',
	city: 'Voorbeeldstad',
	kvk: '12345678',
	vatScheme: 'standard' as const,
	vatPeriod: 'quarter' as const,
	vatId: 'NL001234567B01',
	iban: 'NL91ABNA0417164300',
	accountHolder: 'V. Voorbeeld',
	email: '',
	phone: '',
	paymentTermDays: 14
};

const cost: CostDetails = {
	date: '2026-03-14',
	supplier: 'Bruna / Centrum',
	description: '=HYPERLINK("x")',
	category: 'office',
	total: 1210,
	vat: 'high',
	vatAmount: 210,
	deductibleVat: 210,
	paidWith: 'business'
};

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

async function filled() {
	const db = openDatabase(':memory:');
	saveCompany(db, company);
	const clientId = createClient(db, {
		name: 'Klant BV',
		contact: '',
		address: 'Straat 1',
		postcode: '1234 AB',
		city: 'Plaats',
		email: '',
		kvk: '',
		vatId: '',
		paymentTermDays: null
	});
	const input = {
		clientId,
		invoiceDate: '2026-02-01',
		deliveryDate: '2026-02-01',
		reference: '',
		note: '',
		lines: [{ description: 'Advies', quantity: 100, unitPrice: 10000, vat: 'high' as const }]
	};
	const id = createDraft(db, input);
	issueInvoice(db, id);
	await invoicePdf(db, getInvoice(db, id)!, nl);
	// Changed after its PDF was made: the earlier version stays.
	updateInvoice(db, id, { ...input, note: 'Aangepast' });
	createDraft(db, input); // A draft is left out of the export.
	createCost(db, cost, { name: 'IMG_1.png', type: 'image/png', content: png });
	createCost(db, { ...cost, date: '2025-12-31', supplier: 'Vorig jaar' }, null);
	return db;
}

const lines = (csv: string) => csv.slice(1).split('\r\n').filter(Boolean);

describe('export of a year', () => {
	it('offers the years that have something in them', async () => {
		expect(exportYears(openDatabase(':memory:'))).toEqual([]);
		expect(exportYears(await filled())).toEqual([2026, 2025]);
	});

	it('lists the issued invoices with their amounts', async () => {
		const rows = lines(invoicesCsv(await filled(), 2026, nl));
		expect(rows).toHaveLength(2);
		expect(rows[1]).toBe(
			'2026-0001;Factuur;01-02-2026;01-02-2026;15-02-2026;Klant BV;;;' +
				'100,00;21,00;0,00;0,00;0,00;0,00;0,00;100,00;21,00;121,00;;;'
		);
	});

	it('lists the costs of the year only, with where the receipt is', async () => {
		const rows = lines(costsCsv(await filled(), 2026, nl));
		expect(rows).toHaveLength(2);
		expect(rows[1]).toBe(
			'14-03-2026;Bruna / Centrum;"\'=HYPERLINK(""x"")";Kantoorartikelen;Hoog tarief;' +
				'12,10;10,00;2,10;2,10;Zakelijke rekening;;;bonnen/2026-03-14 Bruna Centrum (1).png;Bon;;;'
		);
	});

	it('writes a ZIP file that another program can unpack', async () => {
		const db = await filled();
		const chunks: Buffer[] = [];
		for await (const chunk of zipChunks(yearFiles(db, 2026, nl))) chunks.push(chunk);
		const dir = mkdtempSync(join(tmpdir(), 'stuiver-zip-'));
		writeFileSync(join(dir, 'year.zip'), Buffer.concat(chunks));
		// Python's zipfile checks every checksum while unpacking.
		execFileSync('python3', ['-I', '-m', 'zipfile', '-e', join(dir, 'year.zip'), join(dir, 'out')]);

		expect(readdirSync(join(dir, 'out', 'facturen')).sort()).toEqual([
			'Factuur 2026-0001 (eerdere versie 1).pdf',
			'Factuur 2026-0001.pdf'
		]);
		expect(readdirSync(join(dir, 'out')).sort()).toEqual([
			'bonnen',
			'facturen',
			'facturen-2026.csv',
			'journaal-2026.csv',
			'kosten-2026.csv'
		]);
		const receipt = join(dir, 'out', 'bonnen', '2026-03-14 Bruna Centrum (1).png');
		expect(readFileSync(receipt)).toEqual(png);
	});

	it('keeps names with accents in a ZIP file', async () => {
		const entries: ZipEntry[] = [{ name: 'bonnen/Café.txt', content: Buffer.from('ja') }];
		const chunks: Buffer[] = [];
		for await (const chunk of zipChunks(entries)) chunks.push(chunk);
		const dir = mkdtempSync(join(tmpdir(), 'stuiver-zip-'));
		writeFileSync(join(dir, 'a.zip'), Buffer.concat(chunks));
		execFileSync('python3', ['-I', '-m', 'zipfile', '-e', join(dir, 'a.zip'), join(dir, 'out')]);
		expect(readdirSync(join(dir, 'out', 'bonnen'))).toEqual(['Café.txt']);
	});
});
