import { describe, expect, it } from 'vitest';
import type { ClientDetails } from './client.ts';
import type { Company } from './company.ts';
import { nl } from './i18n/nl.ts';
import {
	amountOf,
	emptyLine,
	fitVat,
	hasFormErrors,
	invoiceState,
	issueBlockers,
	MAX_LINES,
	openAmount,
	outstandingOf,
	owedBack,
	parseSequence,
	readInvoiceForm,
	totalsOf,
	vatChoices,
	type Invoice,
	type InvoiceSummary,
	type LineItem,
	type LineValues
} from './invoice.ts';

const company: Company = {
	name: 'Voorbeeld Advies',
	address: 'Dorpsstraat 12',
	postcode: '1234 AB',
	city: 'Voorbeeldstad',
	kvk: '12345678',
	vatScheme: 'standard',
	vatPeriod: 'quarter',
	vatId: 'NL001234567B01',
	iban: 'NL91ABNA0417164300',
	accountHolder: 'V. Voorbeeld',
	email: 'info@voorbeeld.nl',
	phone: '06 12345678',
	paymentTermDays: 14
};

const client: ClientDetails = {
	name: 'Bakkerij Jansen',
	contact: '',
	address: 'Molenweg 3',
	postcode: '5678 CD',
	city: 'Broodstad',
	email: '',
	kvk: '',
	vatId: '',
	paymentTermDays: null
};

const hours: LineItem = { description: 'Advies', quantity: 750, unitPrice: 8500, vat: 'high' };
const books: LineItem = { description: 'Boeken', quantity: 200, unitPrice: 1999, vat: 'low' };

describe('vatChoices and fitVat', () => {
	it('offers every charged or reversed kind to a business that charges VAT', () => {
		expect(vatChoices('standard')).toEqual(['high', 'low', 'zero', 'reverse-high', 'reverse-low']);
	});

	it('offers only "none" with the small-business scheme or exempt supplies', () => {
		expect(vatChoices('kor')).toEqual(['none']);
		expect(vatChoices('exempt')).toEqual(['none']);
	});

	it('keeps a kind that fits the scheme and replaces one that does not', () => {
		expect(fitVat('low', 'standard')).toBe('low');
		expect(fitVat('reverse-low', 'standard')).toBe('reverse-low');
		// Saved under the KOR, then the business starts charging VAT.
		expect(fitVat('none', 'standard')).toBe('high');
		for (const kind of ['high', 'low', 'zero', 'reverse-high', 'reverse-low', 'none'] as const) {
			expect(fitVat(kind, 'kor')).toBe('none');
			expect(fitVat(kind, 'exempt')).toBe('none');
		}
	});
});

describe('amountOf and totalsOf', () => {
	it('adds up a hand-worked invoice with two rates', () => {
		// 7,5 × € 85,00 = € 637,50
		expect(amountOf(hours)).toBe(63_750);
		// 2 × € 19,99 = € 39,98
		expect(amountOf(books)).toBe(3998);
		// 21% of € 637,50 = € 133,875 → € 133,88
		// 9% of € 39,98 = € 3,5982 → € 3,60
		// € 677,48 + € 137,48 = € 814,96
		expect(totalsOf([hours, books], '2026-03-01')).toEqual({
			subtotal: 67_748,
			vat: [
				{ kind: 'high', percent: 21, rate: 21, base: 63_750, amount: 13_388 },
				{ kind: 'low', percent: 9, rate: 9, base: 3998, amount: 360 }
			],
			vatTotal: 13_748,
			total: 81_496
		});
	});

	it('rounds the VAT once per rate, not per line', () => {
		// 3 × € 0,50 at 9%: 9% of € 1,50 = € 0,135 → € 0,14 (per line it would be € 0,15)
		const line: LineItem = { description: 'x', quantity: 100, unitPrice: 50, vat: 'low' };
		expect(totalsOf([line, line, line], '2027-01-01').vatTotal).toBe(14);
	});

	it('refuses a year without tax rules', () => {
		expect(() => totalsOf([hours], '2031-01-01')).toThrow(RangeError);
		expect(() => totalsOf([hours], '2025-12-31')).toThrow(RangeError);
	});
});

const standing = (changes: Partial<InvoiceSummary> = {}): InvoiceSummary => ({
	id: 1,
	status: 'issued',
	number: '2026-0001',
	clientId: 1,
	clientName: 'Bakkerij Jansen',
	invoiceDate: '2026-03-01',
	dueDate: '2026-03-15',
	subtotal: 67_748,
	total: 81_496,
	paidAmount: 0,
	isCreditNote: false,
	creditedTotal: 0,
	...changes
});

describe('invoiceState and openAmount', () => {
	const today = '2026-03-10';

	const paid = { paidAmount: 81_496 };
	// Paid while the invoice said € 771,38; it was raised to € 814,96 after that.
	const paidLess = { paidAmount: 77_138 };

	const cases: [string, Partial<InvoiceSummary>, string, string, number][] = [
		['a draft', { status: 'draft', number: null }, today, 'draft', 0],
		['an overdue draft', { status: 'draft', number: null }, '2027-01-01', 'draft', 0],
		['before the due date', {}, today, 'open', 81_496],
		['on the due date', {}, '2026-03-15', 'open', 81_496],
		['the day after the due date', {}, '2026-03-16', 'late', 81_496],
		['paid', paid, '2026-04-01', 'paid', 0],
		['a total of zero', { total: 0 }, '2026-04-01', 'paid', 0],
		// € 814,96 − € 43,58 = € 771,38
		['partly credited, not due', { creditedTotal: -4358 }, today, 'open', 77_138],
		['partly credited, overdue', { creditedTotal: -4358 }, '2026-03-16', 'late', 77_138],
		['credited in full', { creditedTotal: -81_496 }, '2026-04-01', 'credited', 0],
		['one cent short of a full credit', { creditedTotal: -81_495 }, today, 'open', 1],
		['paid and then credited', { ...paid, creditedTotal: -81_496 }, today, 'refund', 0],
		['credited and paid back', { paidAmount: 0, creditedTotal: -81_496 }, today, 'credited', 0],
		['partly credited and the rest paid', { ...paidLess, creditedTotal: -4358 }, today, 'paid', 0],
		// € 814,96 − € 771,38 = € 43,58 is open again
		['raised after it was paid, not due', paidLess, today, 'open', 4358],
		['raised after it was paid, overdue', paidLess, '2026-03-16', 'late', 4358],
		['lowered after it was paid', { ...paid, total: 4358 }, '2026-04-01', 'refund', 0],
		['paid twice', { paidAmount: 162_992 }, '2026-04-01', 'refund', 0],
		['an issued credit note', { isCreditNote: true, total: -81_496 }, today, 'credit-note', 0]
	];

	it.each(cases)('%s', (_name, changes, day, state, open) => {
		expect(invoiceState(standing(changes), day)).toBe(state);
		expect(openAmount(standing(changes))).toBe(open);
	});

	it('say what has to go back to the client', () => {
		expect(owedBack(standing(paid))).toBe(0);
		expect(owedBack(standing({ ...paid, total: 4358 }))).toBe(77_138);
		expect(owedBack(standing({ ...paid, creditedTotal: -4358 }))).toBe(4358);
		expect(owedBack(standing({ creditedTotal: -81_496 }))).toBe(0);
	});
});

describe('outstandingOf', () => {
	it('adds up what is still to be paid, and the part of it that is late', () => {
		const invoices = [
			// Not due yet on 10 March: € 814,96
			standing(),
			// Due on 1 March, partly credited: € 814,96 − € 43,58 = € 771,38
			standing({ dueDate: '2026-03-01', creditedTotal: -4358 }),
			// Due on 1 March as well: € 100,00
			standing({ dueDate: '2026-03-01', total: 10_000 }),
			// Raised after € 771,38 was paid: € 43,58 is open again, and late
			standing({ dueDate: '2026-03-01', paidAmount: 77_138 }),
			// These four count for nothing.
			standing({ status: 'draft', number: null }),
			standing({ paidAmount: 81_496, dueDate: '2026-03-01' }),
			standing({ creditedTotal: -81_496, dueDate: '2026-03-01' }),
			standing({ isCreditNote: true, total: -81_496, dueDate: '2026-03-01' })
		];
		// € 814,96 + € 771,38 + € 100,00 + € 43,58 = € 1.729,92, of which € 914,96 is late
		expect(outstandingOf(invoices, '2026-03-10')).toEqual({ outstanding: 172_992, late: 91_496 });
		// On 1 March nothing is late yet.
		expect(outstandingOf(invoices, '2026-03-01')).toEqual({ outstanding: 172_992, late: 0 });
		expect(outstandingOf([], '2026-03-10')).toEqual({ outstanding: 0, late: 0 });
	});
});

const draft = (changes: Partial<Invoice> = {}, lines: LineItem[] = [hours, books]): Invoice => ({
	id: 1,
	status: 'draft',
	number: null,
	revision: 1,
	clientId: 1,
	invoiceDate: '2026-03-01',
	deliveryDate: '2026-03-01',
	dueDate: '2026-03-15',
	reference: '',
	note: '',
	lines,
	seller: company,
	buyer: client,
	totals: totalsOf(lines, '2026-03-01'),
	payments: [],
	creditFor: null,
	creditedBy: null,
	...changes
});

// The invoice that the credit notes below correct: € 637,50 at 21% and € 39,98 at 9%,
// together € 814,96 with VAT.
const original: NonNullable<Invoice['creditFor']> = {
	id: 9,
	number: '2026-0001',
	invoiceDate: '2026-03-01',
	total: 81_496,
	vatScheme: 'standard',
	vat: [
		{ kind: 'high', base: 63_750 },
		{ kind: 'low', base: 3998 }
	]
};
const turned = (line: LineItem): LineItem => ({ ...line, quantity: -line.quantity });

describe('issueBlockers', () => {
	it('has nothing against a complete invoice', () => {
		expect(issueBlockers(draft())).toEqual([]);
	});

	it('asks for the missing business details', () => {
		const seller = { ...company, kvk: '', vatId: '', iban: '' };
		expect(issueBlockers(draft({ seller }))).toEqual([
			{ kind: 'company', missing: ['kvk', 'vatId', 'iban'] }
		]);
	});

	it('does not ask a KOR business for a VAT id', () => {
		const seller: Company = { ...company, vatScheme: 'kor', vatId: '' };
		expect(issueBlockers(draft({ seller }, [{ ...hours, vat: 'none' }]))).toEqual([]);
	});

	it('asks for the address of the client', () => {
		const buyer = { ...client, address: '', postcode: '', city: '' };
		expect(issueBlockers(draft({ buyer }))).toEqual([
			{ kind: 'client', missing: ['address', 'postcode', 'city'] }
		]);
	});

	it('asks for the VAT id of the client when VAT is reversed', () => {
		for (const vat of ['reverse-high', 'reverse-low'] as const) {
			const lines = [{ ...hours, vat }];
			expect(issueBlockers(draft({}, lines))).toEqual([{ kind: 'client-vat-id' }]);
			const buyer = { ...client, vatId: 'NL009876543B01' };
			expect(issueBlockers(draft({ buyer }, lines))).toEqual([]);
		}
	});

	it('refuses an invoice without lines', () => {
		expect(issueBlockers(draft({}, []))).toEqual([{ kind: 'no-lines' }]);
		expect(issueBlockers(draft({ creditFor: original }, []))).toEqual([{ kind: 'no-lines' }]);
	});

	it('refuses a normal invoice below zero, but not one of exactly zero', () => {
		expect(issueBlockers(draft({}, [turned(hours)]))).toEqual([{ kind: 'negative-total' }]);
		expect(issueBlockers(draft({}, [hours, turned(hours)]))).toEqual([]);
	});

	it('refuses a credit note that does not end below zero', () => {
		expect(issueBlockers(draft({ creditFor: original }, [hours]))).toEqual([
			{ kind: 'credit-not-negative' }
		]);
		expect(issueBlockers(draft({ creditFor: original }, [hours, turned(hours)]))).toEqual([
			{ kind: 'credit-not-negative' }
		]);
	});

	describe('a credit note for an invoice that came to exactly zero', () => {
		// € 100,00 at 21% is € 121,00 with VAT, and € 121,00 was taken off at 0%.
		const charged: LineItem = {
			description: 'Werk',
			quantity: 100,
			unitPrice: 10_000,
			vat: 'high'
		};
		const takenOff: LineItem = {
			description: 'Voorschot',
			quantity: -100,
			unitPrice: 12_100,
			vat: 'zero'
		};
		const nothing: NonNullable<Invoice['creditFor']> = {
			...original,
			total: 0,
			vat: [
				{ kind: 'high', base: 10_000 },
				{ kind: 'zero', base: -12_100 }
			]
		};

		it('may come to zero itself', () => {
			const note = draft({ creditFor: nothing }, [turned(charged), turned(takenOff)]);
			expect(note.totals.total).toBe(0);
			expect(issueBlockers(note)).toEqual([]);
		});

		it('may come to zero when the lines of the invoice cancelled each other at one rate', () => {
			const flat: NonNullable<Invoice['creditFor']> = {
				...original,
				total: 0,
				vat: [{ kind: 'high', base: 0 }]
			};
			const note = draft({ creditFor: flat }, [turned(hours), hours]);
			expect(issueBlockers(note)).toEqual([]);
		});

		it('still cannot charge anything', () => {
			// Only the € 121,00 that was taken off is turned around: the note ends above zero.
			const note = draft({ creditFor: nothing }, [turned(takenOff)]);
			expect(note.totals.total).toBe(12_100);
			expect(issueBlockers(note)).toEqual([{ kind: 'credit-not-negative' }]);
		});

		it('cannot take back more than the nothing the invoice came to', () => {
			// Only the € 100,00 is turned around: € 121,00 back on an invoice of € 0,00.
			const note = draft({ creditFor: nothing }, [turned(charged)]);
			expect(note.totals.total).toBe(-12_100);
			expect(issueBlockers(note)).toEqual([{ kind: 'credit-too-large' }]);
		});
	});

	describe('a credit note for an invoice with a discount at another rate', () => {
		// € 637,50 charged at 21% and € 10,00 taken off at 9%.
		const discount: LineItem = {
			description: 'Korting',
			quantity: -100,
			unitPrice: 1000,
			vat: 'low'
		};
		const withDiscount: NonNullable<Invoice['creditFor']> = {
			...original,
			// € 637,50 + € 133,88 − € 10,00 − € 0,90 = € 760,48
			total: 76_048,
			vat: [
				{ kind: 'high', base: 63_750 },
				{ kind: 'low', base: -1000 }
			]
		};

		it('may turn both around, although its 9% line then ends above zero', () => {
			const note = draft({ creditFor: withDiscount }, [turned(hours), turned(discount)]);
			expect(note.totals.total).toBe(-76_048);
			expect(issueBlockers(note)).toEqual([]);
		});

		it('cannot take back the 21% and leave the discount: that is more than the total', () => {
			// € 637,50 + € 133,88 = € 771,38 back on an invoice of € 760,48. Per rate it fits.
			const note = draft({ creditFor: withDiscount }, [turned(hours)]);
			expect(note.totals.total).toBe(-77_138);
			expect(issueBlockers(note)).toEqual([{ kind: 'credit-too-large' }]);
		});
	});

	it('allows a credit note for exactly the invoice, or for part of it', () => {
		const all = [turned(hours), turned(books)];
		expect(issueBlockers(draft({ creditFor: original }, all))).toEqual([]);
		expect(issueBlockers(draft({ creditFor: original }, [turned(books)]))).toEqual([]);
	});

	it('refuses a credit note that takes back more than the invoice charged', () => {
		// The invoice charged € 814,96; this credit note is one cent more, without VAT.
		const lines: LineItem[] = [
			{ description: 'x', quantity: -100, unitPrice: 81_497, vat: 'zero' }
		];
		expect(issueBlockers(draft({ creditFor: original }, lines))).toEqual([
			{ kind: 'credit-too-large' }
		]);
	});

	it('refuses a credit note that takes back more of one VAT rate than was charged at it', () => {
		// The invoice charged € 39,98 at 9%. Taking back € 40,00 at 9% is two cents too
		// much, although the total stays far below that of the invoice.
		const tooMuch: LineItem[] = [{ ...books, quantity: -100, unitPrice: 4000 }];
		expect(issueBlockers(draft({ creditFor: original }, tooMuch))).toEqual([
			{ kind: 'credit-too-large' }
		]);
		const exactly: LineItem[] = [{ ...books, quantity: -100, unitPrice: 3998 }];
		expect(issueBlockers(draft({ creditFor: original }, exactly))).toEqual([]);
	});

	it('refuses a credit note that charges something extra next to what it takes back', () => {
		// € 637,50 back at 21%, but € 10,00 more charged at 9%: that belongs on an invoice.
		const lines: LineItem[] = [turned(hours), { ...books, quantity: 100, unitPrice: 1000 }];
		expect(issueBlockers(draft({ creditFor: original }, lines))).toEqual([
			{ kind: 'credit-too-large' }
		]);
	});

	it('refuses a credit note dated before the invoice it corrects', () => {
		const all = [turned(hours), turned(books)];
		const early = draft({ creditFor: original, invoiceDate: '2026-02-28' }, all);
		expect(issueBlockers(early)).toEqual([{ kind: 'credit-before-invoice' }]);
		const sameDay = draft({ creditFor: original, invoiceDate: '2026-03-01' }, all);
		expect(issueBlockers(sameDay)).toEqual([]);
	});

	it('asks for your VAT id on anything that shows VAT, whatever the scheme is by now', () => {
		// A credit note for an invoice with VAT, made after moving to the KOR.
		const seller: Company = { ...company, vatScheme: 'kor', vatId: '' };
		const note = draft({ creditFor: original, seller }, [turned(hours), turned(books)]);
		expect(issueBlockers(note)).toEqual([{ kind: 'company', missing: ['vatId'] }]);
	});
});

type Row = Partial<LineValues>;

function form(fields: Record<string, string> = {}, lines: Row[] = [{}]): FormData {
	const data = new FormData();
	const all = {
		clientId: '1',
		invoiceDate: '2026-03-01',
		deliveryDate: '2026-02-28',
		reference: '',
		note: '',
		...fields
	};
	for (const [name, value] of Object.entries(all)) data.append(name, value);
	for (const row of lines) {
		const line = {
			description: 'Advies',
			quantity: '1',
			unitPrice: '85,00',
			vat: 'high',
			...row
		};
		for (const [name, value] of Object.entries(line)) data.append(name, value);
	}
	return data;
}

const standard = vatChoices('standard');
const read = (data: FormData) => readInvoiceForm(data, standard, nl);
const untouched: Row = { description: '', quantity: '1', unitPrice: '' };

describe('readInvoiceForm', () => {
	it('reads a good form in Dutch notation', () => {
		const result = read(
			form({ clientId: '7', reference: '  PO   12 ', note: 'Bedankt!' }, [
				{ description: ' Advies ', quantity: '7,5', unitPrice: '€ 85,00' },
				{ description: 'Opzet', quantity: '1', unitPrice: '1.250,00', vat: 'low' }
			])
		);
		expect(result.draft).toEqual({
			clientId: 7,
			invoiceDate: '2026-03-01',
			deliveryDate: '2026-02-28',
			reference: 'PO 12',
			note: 'Bedankt!',
			lines: [
				// € 85,00 = 8500 cents; 7,5 = 750 hundredths
				{ description: 'Advies', quantity: 750, unitPrice: 8500, vat: 'high' },
				// € 1.250,00 = 125000 cents
				{ description: 'Opzet', quantity: 100, unitPrice: 125_000, vat: 'low' }
			]
		});
		expect(hasFormErrors(result.errors)).toBe(false);
	});

	it('drops lines nothing was typed into, and numbers the errors after that', () => {
		const result = read(form({}, [untouched, {}, untouched]));
		expect(result.draft?.lines).toHaveLength(1);
		const bad = read(form({}, [untouched, { unitPrice: '' }]));
		expect(bad.values.lines).toHaveLength(1);
		expect(bad.errors.line).toEqual([{ unitPrice: nl.invoices.invalid.price }]);
	});

	it('counts a line as untouched with the quantity still "1" or emptied, whatever its VAT', () => {
		const emptied: Row = { description: '  ', quantity: '', unitPrice: ' ' };
		const result = read(form({}, [{ ...untouched, vat: 'low' }, emptied, {}]));
		expect(result.values.lines).toHaveLength(1);
		expect(result.draft?.lines).toEqual([
			{ description: 'Advies', quantity: 100, unitPrice: 8500, vat: 'high' }
		]);
	});

	it('does not drop a line with only a quantity filled in: that line gets the errors', () => {
		const result = read(form({}, [{}, { description: '', quantity: '3', unitPrice: '' }]));
		expect(result.draft).toBeUndefined();
		expect(result.values.lines).toHaveLength(2);
		expect(result.values.lines[1]).toEqual({
			description: '',
			quantity: '3',
			unitPrice: '',
			vat: 'high'
		});
		expect(result.errors.line).toEqual([
			{},
			{ description: nl.invoices.invalid.description, unitPrice: nl.invoices.invalid.price }
		]);
		expect(hasFormErrors(result.errors)).toBe(true);
	});

	it.each(['0', '1,0', '01', '-1', 'veel'])(
		'counts the quantity "%s" as typed in, so the line is not dropped',
		(quantity) => {
			const result = read(form({}, [{ description: '', quantity, unitPrice: '' }]));
			expect(result.values.lines).toHaveLength(1);
			expect(result.errors.line[0]).toMatchObject({
				description: nl.invoices.invalid.description,
				unitPrice: nl.invoices.invalid.price
			});
			// Not "add at least one line": the line is there, it is just not complete.
			expect(result.errors.lines).toBeUndefined();
			expect(result.draft).toBeUndefined();
		}
	);

	it('does not drop a line with only a description or only a price', () => {
		const result = read(
			form({}, [
				{ description: 'Reiskosten', quantity: '1', unitPrice: '' },
				{ description: '', quantity: '1', unitPrice: '12,50' }
			])
		);
		expect(result.draft).toBeUndefined();
		expect(result.errors.line).toEqual([
			{ unitPrice: nl.invoices.invalid.price },
			{ description: nl.invoices.invalid.description }
		]);
	});

	it('gives the price error on the line that misses its price', () => {
		const result = read(form({}, [{}, { description: 'Reiskosten', unitPrice: '' }]));
		expect(result.draft).toBeUndefined();
		expect(result.errors.line).toEqual([{}, { unitPrice: nl.invoices.invalid.price }]);
		expect(hasFormErrors(result.errors)).toBe(true);
	});

	it('asks for a description and a readable quantity', () => {
		const result = read(form({}, [{ description: '', quantity: 'veel' }]));
		expect(result.errors.line).toEqual([
			{
				description: nl.invoices.invalid.description,
				quantity: nl.invoices.invalid.quantity
			}
		]);
		expect(result.draft).toBeUndefined();
	});

	it('asks for at least one line', () => {
		for (const lines of [[], [untouched, untouched]]) {
			const result = read(form({}, lines));
			expect(result.errors.lines).toBe(nl.invoices.invalid.noLines);
			expect(result.draft).toBeUndefined();
		}
	});

	it('takes 100 lines and refuses 101', () => {
		const lines = (count: number) => Array.from({ length: count }, (): Row => ({}));
		expect(read(form({}, lines(MAX_LINES))).draft?.lines).toHaveLength(100);
		const result = read(form({}, lines(MAX_LINES + 1)));
		expect(result.errors.lines).toBe(nl.invoices.invalid.tooManyLines(100));
		expect(result.draft).toBeUndefined();
	});

	it('never leaves out a filled line without saying so', () => {
		// One empty row followed by 101 filled ones: that is too many lines, and the last
		// filled line must not just disappear from the invoice.
		const lines: Row[] = [untouched, ...Array.from({ length: 101 }, (): Row => ({}))];
		const result = read(form({}, lines));
		expect(result.draft).toBeUndefined();
		expect(result.errors.lines).toBe(nl.invoices.invalid.tooManyLines(100));
	});

	it.each(['', 'morgen', '2026-3-1', '2026-02-29', '29-02-2026', '2026-13-01', '2026-04-31'])(
		'refuses the date "%s"',
		(date) => {
			const result = read(form({ invoiceDate: date, deliveryDate: date }));
			expect(result.errors.invoiceDate).toBe(nl.invoices.invalid.date);
			// An empty delivery date is fine: it is the day of the invoice.
			expect(result.errors.deliveryDate).toBe(date === '' ? undefined : nl.invoices.invalid.date);
			expect(result.draft).toBeUndefined();
		}
	);

	it('reads dates the way they are typed', () => {
		const { draft, errors } = read(form({ invoiceDate: '01-03-2026', deliveryDate: '28/2/2026' }));
		expect(errors).toEqual({ line: [{}] });
		expect(draft).toMatchObject({ invoiceDate: '2026-03-01', deliveryDate: '2026-02-28' });
	});

	it('takes this year for a date that was typed without one', () => {
		const data = form({ invoiceDate: '1-3', deliveryDate: '' });
		const { draft } = readInvoiceForm(data, standard, nl, undefined, '2026-12-23');
		expect(draft).toMatchObject({ invoiceDate: '2026-03-01' });
	});

	it('looks back in January for the dates of the invoice, but not for a period', () => {
		const data = form({ invoiceDate: '20-12', deliveryDate: '2812' }, [
			{ periodFrom: '1-1', periodTo: '31-12' },
			{}
		]);
		const { draft } = readInvoiceForm(data, standard, nl, undefined, '2027-01-02');
		expect(draft).toMatchObject({ invoiceDate: '2026-12-20', deliveryDate: '2026-12-28' });
		// A subscription for the whole year that has just begun.
		expect(draft?.lines[0]).toMatchObject({ period: { from: '2027-01-01', to: '2027-12-31' } });
	});

	it('takes an invoice date or delivery date at most half a year ahead', () => {
		const on = (typed: string) =>
			readInvoiceForm(form({ deliveryDate: typed }), standard, nl, undefined, '2027-01-02').values
				.deliveryDate;
		expect(on('4-7')).toBe('2027-07-04');
		expect(on('5-7')).toBe('2026-07-05');
	});

	it('takes the invoice date for a delivery date that was left empty', () => {
		const result = read(form({ invoiceDate: '2026-03-01', deliveryDate: '' }));
		expect(result.errors.deliveryDate).toBeUndefined();
		expect(result.draft?.deliveryDate).toBe('2026-03-01');
		expect(result.values.deliveryDate).toBe('');
	});

	it('refuses an invoice date in a year without rules, but not such a delivery date', () => {
		const result = read(form({ invoiceDate: '2031-01-01' }));
		expect(result.errors.invoiceDate).toBe(nl.invoices.invalid.yearUnknown(2031));
		// For a year in the past there is no update to wait for.
		const early = read(form({ invoiceDate: '2025-12-30', deliveryDate: '' }));
		expect(early.errors.invoiceDate).toBe(nl.invoices.invalid.yearTooEarly(2026));
		expect(result.draft).toBeUndefined();
		expect(read(form({ deliveryDate: '2025-12-31' })).draft?.deliveryDate).toBe('2025-12-31');
	});

	// From 1 March 2026 it is 365 days back to 1 March 2025 and 365 days on to 1 March 2027.
	it.each(['2025-02-28', '2025-03-01', '2026-03-01', '2027-03-01', '2027-03-02'])(
		'takes the delivery date %s, at most 366 days from the invoice date of 1 March 2026',
		(deliveryDate) => {
			const result = read(form({ deliveryDate }));
			expect(result.errors.deliveryDate).toBeUndefined();
			expect(result.draft?.deliveryDate).toBe(deliveryDate);
		}
	);

	it.each(['2025-02-27', '2027-03-03', '1926-02-28', '2062-02-28'])(
		'refuses the delivery date %s, more than 366 days from the invoice date of 1 March 2026',
		(deliveryDate) => {
			const result = read(form({ deliveryDate }));
			expect(result.errors.deliveryDate).toBe(nl.invoices.invalid.deliveryFarOff);
			expect(result.errors.invoiceDate).toBeUndefined();
			expect(result.values.deliveryDate).toBe(deliveryDate);
			expect(result.draft).toBeUndefined();
			expect(hasFormErrors(result.errors)).toBe(true);
		}
	);

	it('counts the 366 days over a leap day as well', () => {
		// 2028 is a leap year: from 1 March 2027 it is 366 days on to 1 March 2028.
		const fine = read(form({ invoiceDate: '2027-03-01', deliveryDate: '2028-03-01' }));
		expect(fine.draft?.deliveryDate).toBe('2028-03-01');
		const far = read(form({ invoiceDate: '2027-03-01', deliveryDate: '2028-03-02' }));
		expect(far.errors.deliveryDate).toBe(nl.invoices.invalid.deliveryFarOff);
	});

	it('does not measure the delivery date against an invoice date that is no date', () => {
		const result = read(form({ invoiceDate: '31-02-2026', deliveryDate: '1926-02-28' }));
		expect(result.errors.invoiceDate).toBe(nl.invoices.invalid.date);
		expect(result.errors.deliveryDate).toBeUndefined();
		const neither = read(form({ invoiceDate: '2026-03-01', deliveryDate: '30-02-1926' }));
		expect(neither.errors.deliveryDate).toBe(nl.invoices.invalid.date);
	});

	it('replaces a kind of VAT that is not allowed by the first one that is', () => {
		for (const vat of ['none', '21', '']) {
			const result = read(form({}, [{ vat }]));
			expect(result.errors.line).toEqual([{}]);
			expect(result.draft?.lines[0]?.vat).toBe('high');
			// The values the form is shown with again hold that kind as well.
			expect(result.values.lines[0]?.vat).toBe('high');
		}
		// Posted while the business charged VAT, read after it joined the KOR.
		const kor = readInvoiceForm(form({}, [{ vat: 'high' }, { vat: 'low' }]), vatChoices('kor'), nl);
		expect(hasFormErrors(kor.errors)).toBe(false);
		expect(kor.draft?.lines.map((line) => line.vat)).toEqual(['none', 'none']);
	});

	it('keeps a kind of VAT that is allowed, and takes the first one when none was posted', () => {
		const kinds = read(
			form(
				{},
				standard.map((vat): Row => ({ vat }))
			)
		);
		expect(kinds.draft?.lines.map((line) => line.vat)).toEqual(standard);
		// A credit note may only use the kinds of its invoice, here 9% and 0%.
		const credit = readInvoiceForm(
			form({}, [{ vat: 'zero' }, { vat: 'high' }]),
			['low', 'zero'],
			nl
		);
		expect(credit.draft?.lines.map((line) => line.vat)).toEqual(['zero', 'low']);
		const data = form({}, []);
		data.append('description', 'Advies');
		data.append('quantity', '1');
		data.append('unitPrice', '85,00');
		expect(read(data).draft?.lines[0]?.vat).toBe('high');
	});

	it('refuses an absurdly large amount', () => {
		// 1 × € 10.000.000,00 is the most a line can be.
		expect(read(form({}, [{ unitPrice: '10.000.000,00' }])).draft).toBeDefined();
		const tooLarge: Row[] = [
			{ unitPrice: '10.000.000,01' },
			{ unitPrice: '-10.000.000,01' },
			{ quantity: '999999', unitPrice: '999.999.999,99' }
		];
		for (const row of tooLarge) {
			const result = read(form({}, [row]));
			expect(result.errors.line).toEqual([{ unitPrice: nl.invoices.invalid.tooLarge }]);
			expect(result.draft).toBeUndefined();
		}
	});

	it('keeps line breaks in a description and tidies other white space', () => {
		const result = read(form({ note: 'een\r\ntwee' }, [{ description: 'Week  1\r\n\tmaandag' }]));
		expect(result.draft?.lines[0]?.description).toBe('Week 1\n maandag');
		expect(result.draft?.note).toBe('een\ntwee');
	});

	it('turns tabs in the note into spaces and leaves its other white space alone', () => {
		const result = read(form({ note: '\tUren:\t7,5\r\n\r\nTot  ziens\rSam \n' }));
		expect(result.draft?.note).toBe('Uren: 7,5\n\nTot  ziens\nSam');
		expect(result.values.note).toBe('Uren: 7,5\n\nTot  ziens\nSam');
	});

	it('takes 15 line breaks in a description and refuses 16', () => {
		const breaks = (count: number) => Array.from({ length: count + 1 }, () => 'x').join('\n');
		expect(read(form({}, [{ description: breaks(15) }])).draft?.lines[0]?.description).toBe(
			breaks(15)
		);
		// "\r\n" and "\r" count as one line break each.
		expect(
			read(form({}, [{ description: breaks(15).replaceAll('\n', '\r\n') }])).draft
		).toBeDefined();
		expect(
			read(form({}, [{ description: breaks(15).replaceAll('\n', '\r') }])).draft
		).toBeDefined();
		const result = read(form({}, [{}, { description: breaks(16) }]));
		expect(result.errors.line).toEqual([
			{},
			{ description: nl.invoices.invalid.tooManyBreaks(15) }
		]);
		expect(result.draft).toBeUndefined();
	});

	it('takes 25 line breaks in the note and refuses 26', () => {
		const breaks = (count: number) => Array.from({ length: count + 1 }, () => 'x').join('\n');
		expect(read(form({ note: breaks(25) })).draft?.note).toBe(breaks(25));
		expect(read(form({ note: breaks(25).replaceAll('\n', '\r\n') })).draft).toBeDefined();
		const result = read(form({ note: breaks(26) }));
		expect(result.errors.note).toBe(nl.invoices.invalid.tooManyBreaks(25));
		expect(result.draft).toBeUndefined();
		expect(hasFormErrors(result.errors)).toBe(true);
	});

	it('limits the reference, the note and the description', () => {
		const good = read(
			form({ reference: 'r'.repeat(100), note: 'n'.repeat(2000) }, [
				{ description: 'd'.repeat(1000) }
			])
		);
		expect(good.draft).toBeDefined();
		const bad = read(
			form({ reference: 'r'.repeat(101), note: 'n'.repeat(2001) }, [
				{ description: 'd'.repeat(1001) }
			])
		);
		expect(bad.errors.reference).toBe(nl.invalid.tooLong(100));
		expect(bad.errors.note).toBe(nl.invalid.tooLong(2000));
		expect(bad.errors.line).toEqual([{ description: nl.invalid.tooLong(1000) }]);
		expect(bad.draft).toBeUndefined();
	});

	it.each(['', '0', '-1', '1.5', 'abc', '01', '1234567890123456'])(
		'refuses the client id "%s"',
		(clientId) => {
			const result = read(form({ clientId }));
			expect(result.errors.clientId).toBe(nl.invoices.invalid.client);
			expect(result.draft).toBeUndefined();
		}
	);

	it('starts an empty line with one piece', () => {
		expect(emptyLine('low')).toEqual({
			description: '',
			quantity: '1',
			unitPrice: '',
			vat: 'low'
		});
	});
});

describe('hasFormErrors', () => {
	it('sees an error on a field, on a line, on the lines as a whole and a blocker', () => {
		expect(hasFormErrors({ line: [] })).toBe(false);
		expect(hasFormErrors({ line: [{}, {}] })).toBe(false);
		expect(hasFormErrors({ line: [], invoiceDate: 'x' })).toBe(true);
		expect(hasFormErrors({ line: [{}, { unitPrice: 'x' }] })).toBe(true);
		expect(hasFormErrors({ line: [], lines: 'x' })).toBe(true);
		expect(hasFormErrors({ line: [], blocked: [{ text: 'x' }] })).toBe(true);
	});
});

describe('parseSequence', () => {
	it('reads a whole number from 1 up to 999999', () => {
		expect(parseSequence('1')).toBe(1);
		expect(parseSequence('38')).toBe(38);
		expect(parseSequence('0038')).toBe(38);
		expect(parseSequence(' 38 ')).toBe(38);
		expect(parseSequence('999999')).toBe(999_999);
	});

	it.each(['0', '000000', '', 'abc', '1234567', '0000038', '-1', '1,5', '1.5', '3e2', '2026-0038'])(
		'refuses "%s"',
		(input) => {
			expect(parseSequence(input)).toBeNull();
		}
	);
});
