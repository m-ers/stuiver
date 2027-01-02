import { describe, expect, it } from 'vitest';
import {
	baseOf,
	copyCostForm,
	costState,
	hasDouble,
	type Cost,
	burdenOf,
	readCostForm,
	hasSameNumber,
	knownCosts,
	isLate,
	isOwed,
	needsFullInvoice,
	supplierMeant,
	receiptTypeOf,
	toCostForm,
	toPurchase,
	schemeForEdit,
	vatOf,
	type CostDetails
} from './cost.ts';
import { nl } from './i18n/nl.ts';
import { vatReturn } from './tax/vat-return.ts';

const today = '2026-12-23';

const form = (fields: Record<string, string>) => {
	const data = new FormData();
	const filled = {
		date: '20-12-2026',
		supplier: 'Bruna',
		description: '',
		category: 'office',
		total: '12,10',
		vat: 'high',
		vatAmount: '',
		...fields
	};
	for (const [name, value] of Object.entries(filled)) data.set(name, value);
	return data;
};
const read = (
	fields: Record<string, string> = {},
	scheme: 'standard' | 'kor' | 'exempt' = 'standard'
) => readCostForm(form(fields), () => scheme, nl, today);

describe('the VAT on a cost', () => {
	const of = (vat: CostDetails['vat'], total: number, extra = {}) =>
		vatOf(
			{ date: '2026-05-01', total, vat, typedVat: 0, category: 'office', ...extra },
			'standard'
		);

	it('is taken out of the amount on the receipt', () => {
		// € 121,00 with 21%: € 100,00 and € 21,00.
		expect(of('high', 12100)).toEqual({ vat: 'high', vatAmount: 2100, deductibleVat: 2100 });
		// € 10,90 with 9%: € 10,00 and € 0,90.
		expect(of('low', 1090)).toEqual({ vat: 'low', vatAmount: 90, deductibleVat: 90 });
		// € 9,99 with 21%: 9,99 × 21 / 121 = 1,7338…, rounded to € 1,73.
		expect(of('high', 999).vatAmount).toBe(173);
	});

	it('is typed over from a receipt with more than one rate', () => {
		expect(of('mixed', 5000, { typedVat: 612 })).toEqual({
			vat: 'mixed',
			vatAmount: 612,
			deductibleVat: 612
		});
	});

	it('is worked out on top of an invoice from abroad or with reversed VAT', () => {
		// € 100,00 without VAT: € 21,00 is owed here and deducted again.
		for (const kind of ['eu', 'outside-eu', 'reverse'] as const) {
			expect(of(kind, 10000)).toEqual({ vat: kind, vatAmount: 2100, deductibleVat: 2100 });
		}
	});

	it('is nothing without VAT on the receipt', () => {
		expect(of('none', 5000)).toEqual({ vat: 'none', vatAmount: 0, deductibleVat: 0 });
	});

	it('is not deducted for food and drink in a restaurant', () => {
		expect(of('low', 5450, { category: 'hospitality' })).toEqual({
			vat: 'low',
			vatAmount: 450,
			deductibleVat: 0
		});
	});

	it('is left out of a receipt under the small-business scheme or with exempt work', () => {
		for (const scheme of ['kor', 'exempt'] as const) {
			expect(
				vatOf(
					{ date: '2026-05-01', total: 12100, vat: 'high', typedVat: 0, category: 'office' },
					scheme
				)
			).toEqual({ vat: 'none', vatAmount: 0, deductibleVat: 0 });
		}
	});

	it('is still owed there when reversed or from abroad, and not deducted', () => {
		// € 100,00 without VAT: € 21,00 is owed and nothing comes back.
		for (const scheme of ['kor', 'exempt'] as const) {
			for (const vat of ['reverse', 'eu', 'outside-eu'] as const) {
				expect(
					vatOf(
						{ date: '2026-05-01', total: 10000, vat, typedVat: 0, category: 'software' },
						scheme
					)
				).toEqual({ vat, vatAmount: 2100, deductibleVat: 0 });
			}
		}
	});

	it('follows the sign of a refund', () => {
		expect(of('high', -12100)).toEqual({ vat: 'high', vatAmount: -2100, deductibleVat: -2100 });
	});
});

describe('what a cost comes to', () => {
	const cost = (fields: Partial<CostDetails>): CostDetails => ({
		date: '2026-05-01',
		supplier: 'Bruna',
		description: '',
		category: 'office',
		total: 12100,
		vat: 'high',
		vatAmount: 2100,
		deductibleVat: 2100,
		paidWith: 'business',
		...fields
	});

	it('is the amount without the VAT that is deducted', () => {
		expect(baseOf(cost({}))).toBe(10000);
		expect(burdenOf(cost({}))).toBe(10000);
	});

	it('includes VAT that cannot be deducted', () => {
		const dinner = cost({
			category: 'hospitality',
			total: 5450,
			vat: 'low',
			vatAmount: 450,
			deductibleVat: 0
		});
		expect(baseOf(dinner)).toBe(5000);
		expect(burdenOf(dinner)).toBe(5450);
	});

	it('is the invoice amount when the VAT is owed here', () => {
		const hosting = cost({ total: 10000, vat: 'eu', vatAmount: 2100, deductibleVat: 2100 });
		expect(baseOf(hosting)).toBe(10000);
		expect(burdenOf(hosting)).toBe(10000);
	});

	it('goes into the VAT return in the right boxes', () => {
		const filed = vatReturn(
			[],
			[
				cost({}),
				cost({ total: 10000, vat: 'eu', vatAmount: 2100, deductibleVat: 2100 }),
				cost({ total: 5000, vat: 'outside-eu', vatAmount: 1050, deductibleVat: 1050 }),
				cost({ total: 5000, vat: 'none', vatAmount: 0, deductibleVat: 0 })
			].map(toPurchase)
		);
		expect(filed['4b']).toEqual({ base: 100, vat: 21 });
		expect(filed['4a']).toEqual({ base: 50, vat: 10 });
		// € 21,00 + € 21,00 + € 10,50 = € 52,50, rounded up in favour of the business.
		expect(filed['5b'].vat).toBe(53);
	});
});

describe('the form of a cost', () => {
	it('reads a receipt with VAT', () => {
		const { cost, errors } = read();
		expect(errors).toEqual({});
		expect(cost).toEqual({
			date: '2026-12-20',
			supplier: 'Bruna',
			description: '',
			category: 'office',
			total: 1210,
			vat: 'high',
			vatAmount: 210,
			deductibleVat: 210,
			paidWith: 'business'
		});
	});

	it('keeps that private money was used, from the form and back into it', () => {
		const { cost, values } = read({ paidWith: 'private' });
		expect(values.paidWith).toBe('private');
		expect(cost?.paidWith).toBe('private');
		// What the screen for changing it starts with, and sends back.
		expect(toCostForm(cost!, 'nl-NL').paidWith).toBe('private');
	});

	it('takes the business account when nothing else was chosen, and refuses the unknown', () => {
		expect(read().cost?.paidWith).toBe('business');
		expect(read({ paidWith: 'cash' }).errors.paidWith).toBe(nl.costs.invalid.paidWith);
	});

	it('asks no VAT of a business that deducts none', () => {
		const { cost, values } = read({ vat: 'high' }, 'kor');
		expect(values.vat).toBe('none');
		expect(cost).toMatchObject({ total: 1210, vat: 'none', vatAmount: 0, deductibleVat: 0 });
	});

	it('keeps reversed VAT for a business that deducts none', () => {
		const { cost, values } = read({ vat: 'eu', total: '100' }, 'kor');
		expect(values.vat).toBe('eu');
		expect(cost).toMatchObject({ vat: 'eu', vatAmount: 2100, deductibleVat: 0 });
	});

	it('says what is missing', () => {
		const { cost, errors } = read({ date: '', supplier: '', category: '', total: '' });
		expect(cost).toBeUndefined();
		expect(errors).toEqual({
			date: nl.costs.invalid.date,
			supplier: nl.costs.invalid.supplierMissing,
			category: nl.costs.invalid.categoryMissing,
			total: nl.costs.invalid.amountMissing
		});
	});

	it('refuses a date in the future or in a year without tax figures', () => {
		expect(read({ date: '24-12-2026' }).errors.date).toBe(nl.costs.invalid.dateInFuture);
		expect(read({ date: '01-05-2019' }).errors.date).toBe(nl.costs.invalid.yearTooEarly(2026));
		const later = readCostForm(form({ date: '1-5-2031' }), () => 'standard', nl, '2031-05-02');
		expect(later.errors.date).toBe(nl.costs.invalid.yearUnknown(2031));
	});

	it('looks back in January for what was bought and paid, but not for the day to pay by', () => {
		const typed = { date: '28-12', kind: 'invoice', dueDate: '27-1', paid: '1', paidDate: '3012' };
		const { values } = readCostForm(form(typed), () => 'standard', nl, '2027-01-02');
		expect(values).toMatchObject({
			date: '2026-12-28',
			dueDate: '2027-01-27',
			paidDate: '2026-12-30'
		});
	});

	it('refuses a day just ahead typed without a year, and does not book it a year back', () => {
		const typed = { date: '3-1', kind: 'invoice', paid: '1', paidDate: '0401' };
		const { values, errors } = readCostForm(form(typed), () => 'standard', nl, '2027-01-02');
		expect(values).toMatchObject({ date: '2027-01-03', paidDate: '2027-01-04' });
		expect(errors.date).toBe(nl.costs.invalid.dateInFuture);
		expect(errors.paidDate).toBe(nl.costs.invalid.dateInFuture);
	});

	it('refuses an amount that is none, or nothing', () => {
		expect(read({ total: 'twaalf' }).errors.total).toBe(nl.costs.invalid.amount);
		expect(read({ total: '0' }).errors.total).toBe(nl.costs.invalid.amountZero);
		expect(read({ total: '20.000.000' }).errors.total).toBe(nl.costs.invalid.amountTooLarge);
	});

	it('asks the VAT of a receipt with more than one rate', () => {
		expect(read({ vat: 'mixed' }).errors.vatAmount).toBe(nl.costs.invalid.vatAmountMissing);
		expect(read({ vat: 'mixed', vatAmount: '12,10' }).errors.vatAmount).toBe(
			nl.costs.invalid.vatAmountTooLarge
		);
		expect(read({ vat: 'mixed', vatAmount: '1,50' }).cost).toMatchObject({
			vat: 'mixed',
			vatAmount: 150,
			deductibleVat: 150,
			paidWith: 'business'
		});
	});

	it('forgets a typed VAT amount when one rate applies', () => {
		const { cost, values } = read({ vat: 'low', total: '10,90', vatAmount: '5,00' });
		expect(values.vatAmount).toBe('');
		expect(cost).toMatchObject({ vatAmount: 90 });
	});

	it('refuses a kind of VAT or a category that does not exist', () => {
		expect(read({ vat: 'half' }).errors.vat).toBe(nl.costs.invalid.vat);
		expect(read({ category: 'yachts' }).errors.category).toBe(nl.costs.invalid.categoryMissing);
	});

	it('shows a saved cost in the form as it was typed', () => {
		const { cost } = read({ vat: 'mixed', total: '1.234,50', vatAmount: '100' });
		expect(toCostForm(cost!, 'nl-NL')).toEqual({
			date: '2026-12-20',
			supplier: 'Bruna',
			description: '',
			category: 'office',
			total: '1234,50',
			vat: 'mixed',
			vatAmount: '100,00',
			paidWith: 'business',
			depreciate: '',
			usefulYears: '5',
			residualValue: '',
			kind: 'receipt',
			invoiceNumber: '',
			dueDate: '',
			paid: '',
			paidDate: expect.any(String)
		});
	});
});

describe('the kind of file of a receipt', () => {
	const bytes = (...start: number[]) => Uint8Array.from([...start, 0, 0, 0, 0, 0, 0, 0, 0]);
	const ascii = (text: string) => bytes(...[...text].map((letter) => letter.charCodeAt(0)));

	it('is read from the file itself', () => {
		expect(receiptTypeOf(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
		expect(receiptTypeOf(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png');
		expect(receiptTypeOf(ascii('RIFF????WEBPVP8 '))).toBe('image/webp');
		expect(receiptTypeOf(ascii('%PDF-1.7'))).toBe('application/pdf');
	});

	it('is none for anything else', () => {
		expect(receiptTypeOf(ascii('<html><script>'))).toBeNull();
		expect(receiptTypeOf(ascii('<svg xmlns='))).toBeNull();
		expect(receiptTypeOf(ascii('RIFF????WAVEfmt '))).toBeNull();
		expect(receiptTypeOf(new Uint8Array())).toBeNull();
	});
});

describe('the scheme under which a cost is changed', () => {
	const saved = (fields: Partial<CostDetails>): CostDetails => ({
		date: '2026-05-01',
		supplier: 'Figma',
		description: '',
		category: 'software',
		total: 10_000,
		vat: 'eu',
		vatAmount: 2100,
		deductibleVat: 0,
		paidWith: 'business',
		...fields
	});

	it('is the one it was saved under', () => {
		expect(schemeForEdit(saved({}), 'standard')).toBe('kor');
		expect(schemeForEdit(saved({ deductibleVat: 2100 }), 'kor')).toBe('standard');
	});

	it('is that of now for owed VAT on food and drink', () => {
		expect(schemeForEdit(saved({ category: 'hospitality' }), 'kor')).toBe('kor');
		expect(schemeForEdit(saved({ category: 'hospitality' }), 'standard')).toBe('standard');
	});
});

describe('the question about depreciation', () => {
	const read = (fields: Record<string, string>, scheme: 'standard' | 'kor' = 'standard') => {
		const form = new FormData();
		const all = {
			date: '2026-04-02',
			supplier: 'Coolblue',
			category: 'equipment',
			total: '544,50',
			vat: 'high',
			depreciate: '1',
			usefulYears: '5',
			...fields
		};
		for (const [name, value] of Object.entries(all)) form.set(name, value);
		return readCostForm(form, () => scheme, nl, '2026-12-23');
	};

	it('is kept from € 450 without the VAT that is deducted', () => {
		// € 544,50 is € 450,00 and € 94,50 VAT.
		expect(read({}).cost?.depreciation).toEqual({ years: 5, residualValue: 0 });
		// € 544,49 is € 449,99: too small, whatever is sent along.
		const small = read({ total: '544,49', usefulYears: 'x' });
		expect(small.cost).toBeDefined();
		expect(small.cost).not.toHaveProperty('depreciation');
		expect(small.values.depreciate).toBe('');
	});

	it('counts VAT that cannot be deducted as part of the cost', () => {
		expect(read({ total: '450' }, 'kor').cost?.depreciation).toBeDefined();
		expect(read({ total: '450' }).cost).not.toHaveProperty('depreciation');
	});

	it('is not answered yes by itself', () => {
		expect(read({ depreciate: '' }).cost).not.toHaveProperty('depreciation');
	});

	it('takes a residual value below the cost', () => {
		expect(read({ residualValue: '100' }).cost?.depreciation).toEqual({
			years: 5,
			residualValue: 10_000
		});
		expect(read({ residualValue: '450' }).errors.residualValue).toBeDefined();
		expect(read({ residualValue: '-1' }).errors.residualValue).toBeDefined();
	});

	it.each(['1', '51', '2,5', 'vijf'])('refuses %s years', (usefulYears) => {
		expect(read({ usefulYears }).errors.usefulYears).toBeDefined();
	});
});

describe('copying a cost', () => {
	const cost: CostDetails = {
		date: '2026-03-02',
		supplier: 'Bruna',
		description: 'Printpapier',
		category: 'office',
		total: 12_100,
		vat: 'mixed',
		vatAmount: 1500,
		deductibleVat: 1500,
		paidWith: 'private'
	};

	it('fills the form with everything but the date, which is today', () => {
		expect(copyCostForm(cost, 'standard', 'nl-NL', '2026-12-23')).toEqual({
			date: '2026-12-23',
			supplier: 'Bruna',
			description: 'Printpapier',
			category: 'office',
			total: '121,00',
			vat: 'mixed',
			vatAmount: '15,00',
			paidWith: 'private',
			depreciate: '',
			usefulYears: '5',
			residualValue: '',
			kind: 'receipt',
			invoiceNumber: '',
			dueDate: '',
			paid: '',
			paidDate: '2026-12-23'
		});
	});

	it('leaves the VAT of a receipt behind for a business that deducts nothing', () => {
		expect(copyCostForm(cost, 'kor', 'nl-NL', '2026-12-23')).toMatchObject({
			vat: 'none',
			vatAmount: ''
		});
		expect(copyCostForm({ ...cost, vat: 'eu' }, 'kor', 'nl-NL', '2026-12-23').vat).toBe('eu');
	});
});

describe('a cost that may be entered twice', () => {
	const cost = (id: number, fields: Partial<Cost> = {}) =>
		({ id, supplier: 'Bruna', date: '2026-03-02', total: 1210, ...fields }) as Cost;

	it('has the same supplier, date and amount as another', () => {
		expect(hasDouble(cost(1), [cost(1), cost(2, { supplier: ' bruna' })])).toBe(true);
		expect(hasDouble(cost(1), [cost(1), cost(2, { total: 1211 })])).toBe(false);
		expect(hasDouble(cost(1), [cost(1), cost(2, { date: '2026-03-03' })])).toBe(false);
	});

	it('is seen while it is being entered, before it has a number of its own', () => {
		const known = knownCosts([cost(1)]);
		const typed = { supplier: 'bruna', date: '2026-03-02', total: 1210 };
		expect(hasDouble(typed, known)).toBe(true);
		expect(hasDouble({ ...typed, id: 1 }, known)).toBe(false);
		expect(hasDouble({ ...typed, total: 1211 }, known)).toBe(false);
	});
});

describe('the supplier that is meant by a name that is not known', () => {
	const known = [{ name: 'KPN Zakelijk' }, { name: 'Transavia' }, { name: 'Café Été' }];

	it('is one that has what was typed at the start of a word', () => {
		expect(supplierMeant('kpn', known)).toBe('KPN Zakelijk');
		expect(supplierMeant('zakelijk', known)).toBe('KPN Zakelijk');
		expect(supplierMeant('cafe e', known)).toBe('Café Été');
	});

	it('is nobody for a name that is known, new or empty', () => {
		expect(supplierMeant('KPN zakelijk ', known)).toBeUndefined();
		expect(supplierMeant('KPN', [...known, { name: 'KPN' }])).toBeUndefined();
		// Only somewhere inside a word, which says nothing.
		expect(supplierMeant('NS', known)).toBeUndefined();
		expect(supplierMeant(' ', known)).toBeUndefined();
	});
});

describe('an invoice of a supplier', () => {
	const invoice = { kind: 'invoice', invoiceNumber: 'F-12' };

	it('is owed until it is paid, and is due in thirty days when nothing is said', () => {
		const { cost } = read({ ...invoice, paidWith: 'private' });
		expect(cost!.invoice).toEqual({ number: 'F-12', dueDate: '2027-01-19', paidDate: null });
		// Nothing has paid it, whatever was in that field.
		expect(cost!.paidWith).toBe('business');
		expect(isOwed(cost!)).toBe(true);
		expect(isLate(cost!, '2027-01-19')).toBe(false);
		expect(isLate(cost!, '2027-01-20')).toBe(true);
	});

	it('can be paid already', () => {
		const { cost } = read({ ...invoice, paid: '1', paidDate: '2026-12-21', paidWith: 'private' });
		expect(cost!.invoice!.paidDate).toBe('2026-12-21');
		expect(cost!.paidWith).toBe('private');
		expect(isOwed(cost!)).toBe(false);
	});

	it('is still to be received when it is below zero, and never late', () => {
		const owed = { number: '', dueDate: '2027-01-19', paidDate: null };
		const state = (total: number, on: string, paidDate: string | null = null) =>
			costState({ total, invoice: { ...owed, paidDate } }, on);
		expect(state(5000, '2027-01-19')).toBe('open');
		expect(state(5000, '2027-01-20')).toBe('late');
		expect(state(-5000, '2027-01-19')).toBe('receive');
		expect(state(-5000, '2027-01-20')).toBe('receive');
		expect(state(-5000, '2027-01-20', '2027-01-20')).toBe('paid');
		expect(costState({ total: -5000, invoice: null }, '2027-01-20')).toBe('paid');
	});

	it('refuses a due date before its date, and a payment in the future', () => {
		expect(read({ ...invoice, dueDate: '2026-12-01' }).errors).toHaveProperty('dueDate');
		expect(read({ ...invoice, paid: '1', paidDate: '2027-02-01' }).errors).toHaveProperty(
			'paidDate'
		);
	});

	it('is warned about when the number is there already, however it is written', () => {
		const known = [{ id: 1, supplier: 'Bruna', number: 'F 12' }];
		expect(hasSameNumber('bruna ', 'f12', known)).toBe(true);
		expect(hasSameNumber('Bruna', 'f12', known, 1)).toBe(false);
		expect(hasSameNumber('NS', 'F 12', known)).toBe(false);
		expect(hasSameNumber('Bruna', '', known)).toBe(false);
	});

	it('cannot be a mere receipt above the limit when VAT is deducted', () => {
		expect(needsFullInvoice(10_000, 1736, 2026)).toBe(false);
		expect(needsFullInvoice(10_001, 1736, 2026)).toBe(true);
		expect(needsFullInvoice(50_000, 0, 2026)).toBe(false);
	});
});
