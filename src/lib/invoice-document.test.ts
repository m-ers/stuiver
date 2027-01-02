import { describe, expect, it } from 'vitest';
import { nl } from './i18n/nl.ts';
import { invoiceDocument } from './invoice-document.ts';
import { sample, sampleLines } from './server/invoice-samples.ts';

// formatMoney puts a no-break space between the euro sign and the amount.
const eur = (amount: string) => `€\u00a0${amount}`;
// In the sentence to pay from, such spaces keep the account number on one line.
const iban = 'NL91\u00a0ABNA\u00a00417\u00a01643\u00a000';

describe('invoiceDocument', () => {
	it('states everything an invoice with VAT has to state', () => {
		const { issued } = sample();
		const document = invoiceDocument(issued(), nl);

		expect(document.title).toBe('Factuur');
		expect(document.number).toBe('2027-0001');
		expect(document.draft).toBe(false);
		expect(document.seller).toEqual({
			name: 'Jansen Ontwerp',
			details: [
				'Kerkstraat 12',
				'3511 AB Utrecht',
				'KvK 12345678',
				'Btw-id NL001234567B01',
				'IBAN NL91 ABNA 0417 1643 00',
				'sam@jansenontwerp.example',
				'030 123 45 67'
			]
		});
		// The client's own VAT id is only printed when the VAT is reversed to them.
		expect(document.buyer).toEqual([
			'Bakkerij De Korenbloem B.V.',
			'T.a.v. Fatima El Amrani',
			'Molenweg 4',
			'3811 CD Amersfoort'
		]);
		// 4 January 2027 plus the 14 days of the business is 18 January 2027.
		expect(document.facts).toEqual([
			{ label: 'Factuurnummer', value: '2027-0001' },
			{ label: 'Factuurdatum', value: '4 januari 2027' },
			{ label: 'Leverdatum', value: '31 december 2026' },
			{ label: 'Vervaldatum', value: '18 januari 2027' }
		]);
		expect(document.columns).toEqual({
			description: 'Omschrijving',
			quantity: 'Aantal',
			unitPrice: 'Prijs',
			vat: 'Btw',
			amount: 'Bedrag'
		});
		expect(document.rows).toEqual([
			{
				description: 'Ontwerp huisstijl',
				quantity: '1',
				unitPrice: eur('1.250,00'),
				vat: '21%',
				amount: eur('1.250,00')
			},
			{
				description: 'Uren website, januari',
				quantity: '7,5',
				unitPrice: eur('85,00'),
				vat: '21%',
				amount: eur('637,50')
			},
			{
				description: 'Vakboek typografie',
				quantity: '2',
				unitPrice: eur('19,99'),
				vat: '9%',
				amount: eur('39,98')
			}
		]);
		// See the sum worked out at sampleLines.
		expect(document.totals).toEqual([
			{ label: 'Subtotaal', value: eur('1.927,48'), strong: false },
			{ label: `21% btw over ${eur('1.887,50')}`, value: eur('396,38'), strong: false },
			{ label: `9% btw over ${eur('39,98')}`, value: eur('3,60'), strong: false },
			{ label: 'Totaal', value: eur('2.327,46'), strong: true }
		]);
		expect(document.remarks).toEqual([
			`Graag ${eur('2.327,46')} uiterlijk 18 januari 2027 overmaken op ${iban} t.n.v. S. Jansen, onder vermelding van factuurnummer 2027-0001.`
		]);
		expect(document.fileName).toBe('Factuur 2027-0001.pdf');
	});

	it('names a single rate without repeating the amount it is over', () => {
		const { issued } = sample();
		const document = invoiceDocument(issued([sampleLines[1]!]), nl);
		// 21% of € 637,50 = € 133,875 → € 133,88
		expect(document.totals).toEqual([
			{ label: 'Subtotaal', value: eur('637,50'), strong: false },
			{ label: '21% btw', value: eur('133,88'), strong: false },
			{ label: 'Totaal', value: eur('771,38'), strong: true }
		]);
	});

	it('shows no VAT under the small-business scheme and says why', () => {
		const { issued } = sample({ vatScheme: 'kor', vatId: '' });
		const document = invoiceDocument(issued(), nl);
		expect(document.columns.vat).toBeNull();
		expect(document.rows.map((row) => row.vat)).toEqual(['', '', '']);
		expect(document.totals).toEqual([{ label: 'Totaal', value: eur('1.927,48'), strong: true }]);
		expect(document.remarks[0]).toBe(
			'Vrijgesteld van btw op grond van de kleineondernemersregeling.'
		);
		expect(document.seller.details).not.toContain('Btw-id ');
		expect(document.remarks[1]).toContain(eur('1.927,48'));
	});

	it('says that an exemption applies for a business with exempt work only', () => {
		const { issued } = sample({ vatScheme: 'exempt', vatId: '' });
		const document = invoiceDocument(issued(), nl);
		expect(document.columns.vat).toBeNull();
		expect(document.remarks[0]).toBe('Vrijgesteld van btw.');
	});

	it('names the rate and the VAT id of the client when the VAT is reversed', () => {
		const { issued } = sample();
		const lines = [{ ...sampleLines[1]!, vat: 'reverse-high' as const }];
		const document = invoiceDocument(issued(lines), nl);
		expect(document.buyer.at(-1)).toBe('Btw-id NL009876543B01');
		expect(document.rows[0]!.vat).toBe('Verlegd');
		expect(document.totals).toEqual([
			{ label: 'Subtotaal', value: eur('637,50'), strong: false },
			{ label: 'Btw verlegd (21%)', value: eur('0,00'), strong: false },
			{ label: 'Totaal', value: eur('637,50'), strong: true }
		]);
	});

	it('keeps reversed and charged VAT apart, each with the amount it is over', () => {
		const { issued } = sample();
		const lines = [sampleLines[0]!, { ...sampleLines[1]!, vat: 'reverse-low' as const }];
		const document = invoiceDocument(issued(lines), nl);
		// 21% of € 1.250,00 = € 262,50; the € 637,50 is reversed at 9%.
		expect(document.totals).toEqual([
			{ label: 'Subtotaal', value: eur('1.887,50'), strong: false },
			{ label: `21% btw over ${eur('1.250,00')}`, value: eur('262,50'), strong: false },
			{ label: `Btw verlegd (9%) over ${eur('637,50')}`, value: eur('0,00'), strong: false },
			{ label: 'Totaal', value: eur('2.150,00'), strong: true }
		]);
	});

	it('states the delivery date also when it is the day of the invoice', () => {
		const invoice = sample().issued();
		const document = invoiceDocument({ ...invoice, deliveryDate: invoice.invoiceDate }, nl);
		expect(document.facts.map((fact) => fact.label)).toEqual([
			'Factuurnummer',
			'Factuurdatum',
			'Leverdatum',
			'Vervaldatum'
		]);
	});

	it('makes a credit note point to its invoice and leaves out how to pay', () => {
		const { issued, creditNote } = sample();
		const invoice = issued();
		const document = invoiceDocument(creditNote(invoice.id), nl);
		expect(document.title).toBe('Creditfactuur');
		expect(document.number).toBe('2027-0002');
		expect(document.facts.map((fact) => fact.label)).toEqual([
			'Factuurnummer',
			'Factuurdatum',
			'Leverdatum'
		]);
		expect(document.rows[1]).toEqual({
			description: 'Uren website, januari',
			quantity: '-7,5',
			unitPrice: eur('85,00'),
			vat: '21%',
			amount: eur('-637,50')
		});
		expect(document.totals.at(-1)).toEqual({
			label: 'Totaal',
			value: eur('-2.327,46'),
			strong: true
		});
		expect(document.remarks).toEqual(['Creditfactuur bij factuur 2027-0001 van 4 januari 2027.']);
		expect(document.fileName).toBe('Creditfactuur 2027-0002.pdf');
	});

	it('marks a draft as a draft and promises no number yet', () => {
		const { draft, invoice } = sample();
		const document = invoiceDocument(
			invoice(draft(undefined, { reference: 'Order 4411', note: 'Bedankt voor de opdracht.' })),
			nl
		);
		expect(document.draft).toBe(true);
		expect(document.number).toBe('Concept');
		expect(document.facts[0]).toEqual({ label: 'Factuurnummer', value: 'Concept' });
		expect(document.facts.at(-1)).toEqual({ label: 'Referentie', value: 'Order 4411' });
		expect(document.remarks).toEqual([
			'Bedankt voor de opdracht.',
			`Graag ${eur('2.327,46')} uiterlijk 18 januari 2027 overmaken op ${iban} t.n.v. S. Jansen, onder vermelding van het factuurnummer.`
		]);
		expect(document.fileName).toBe('Factuur concept.pdf');
	});

	it('uses the name of the business when the bank account has no other holder', () => {
		const { issued } = sample({ accountHolder: '' });
		expect(invoiceDocument(issued(), nl).remarks[0]).toContain('t.n.v. Jansen Ontwerp,');
	});

	it('follows the payment term of the client when it has one', () => {
		const { issued } = sample({}, { paymentTermDays: 30 });
		// 4 January 2027 plus 30 days is 3 February 2027.
		expect(invoiceDocument(issued(), nl).facts.at(-1)).toEqual({
			label: 'Vervaldatum',
			value: '3 februari 2027'
		});
	});
});
