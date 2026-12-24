import { describe, expect, it } from 'vitest';
import { MAX_RECEIPT_BYTES, type CostDetails } from '../cost.ts';
import {
	createCost,
	deleteCost,
	getCost,
	getReceipt,
	listCosts,
	listSuppliers,
	readReceipt,
	updateCost,
	type NewReceipt
} from './costs.ts';
import { openDatabase } from './db.ts';

const memory = () => openDatabase(':memory:');

const paper: CostDetails = {
	date: '2026-06-01',
	supplier: 'Bruna',
	description: 'Printpapier',
	category: 'office',
	total: 1210,
	vat: 'high',
	vatAmount: 210,
	deductibleVat: 210,
	paidWith: 'business'
};

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const photo: NewReceipt = { name: 'bon.jpg', type: 'image/jpeg', content: jpeg };

describe('costs', () => {
	it('are kept as they were entered', () => {
		const db = memory();
		const id = createCost(db, paper, null);
		expect(getCost(db, id)).toEqual({ ...paper, id, contactId: 1, receipt: null });
		expect(getCost(db, id + 1)).toBeUndefined();
	});

	it('keep that they were paid with private money, also when changed', () => {
		const db = memory();
		const id = createCost(db, { ...paper, paidWith: 'private' }, null);
		expect(getCost(db, id)?.paidWith).toBe('private');
		expect(listCosts(db)[0]?.paidWith).toBe('private');
		updateCost(db, id, { ...paper, paidWith: 'private', supplier: 'NS' }, 'keep');
		expect(getCost(db, id)?.paidWith).toBe('private');
		updateCost(db, id, paper, 'keep');
		expect(getCost(db, id)?.paidWith).toBe('business');
		updateCost(db, id, { ...paper, paidWith: 'private' }, 'keep');
		expect(getCost(db, id)?.paidWith).toBe('private');
	});

	it('are listed with the newest first', () => {
		const db = memory();
		const first = createCost(db, paper, null);
		const later = createCost(db, { ...paper, date: '2026-07-01' }, null);
		const sameDay = createCost(db, paper, null);
		expect(listCosts(db).map((cost) => cost.id)).toEqual([later, sameDay, first]);
	});

	it('are changed and removed', () => {
		const db = memory();
		const id = createCost(db, paper, null);
		expect(
			updateCost(db, id, { ...paper, total: 2420, vatAmount: 420, deductibleVat: 420 }, 'keep')
		).toBe(true);
		expect(getCost(db, id)).toMatchObject({ total: 2420, vatAmount: 420 });
		expect(updateCost(db, id + 1, paper, 'keep')).toBe(false);
		expect(deleteCost(db, id)).toBe(true);
		expect(deleteCost(db, id)).toBe(false);
		expect(listCosts(db)).toEqual([]);
	});

	it('refuse more deductible VAT than there is VAT', () => {
		const db = memory();
		expect(() => createCost(db, { ...paper, deductibleVat: 211 }, null)).toThrow();
	});

	it('offer the suppliers that were used before, the most used first', () => {
		const db = memory();
		createCost(db, { ...paper, supplier: 'NS' }, null);
		createCost(db, paper, null);
		createCost(db, { ...paper, supplier: 'bruna' }, null);
		expect(listSuppliers(db).map(({ name }) => name.toLowerCase())).toEqual(['bruna', 'ns']);
	});

	it('come with the category and VAT of their last cost', () => {
		const db = memory();
		createCost(db, { ...paper, supplier: 'NS', date: '2026-06-02', category: 'travel' }, null);
		createCost(db, { ...paper, supplier: 'ns', date: '2026-06-01', category: 'other' }, null);
		expect(listSuppliers(db)).toEqual([
			{ name: 'NS', date: '2026-06-02', category: 'travel', vat: paper.vat }
		]);
	});
});

describe('the receipt of a cost', () => {
	it('is kept with it', () => {
		const db = memory();
		const id = createCost(db, paper, photo);
		expect(getCost(db, id)?.receipt).toEqual({ name: 'bon.jpg', type: 'image/jpeg', size: 8 });
		expect(getReceipt(db, id)).toEqual(photo);
		expect(listCosts(db)[0]?.receipt?.name).toBe('bon.jpg');
	});

	it('stays, is replaced or is taken away when the cost is changed', () => {
		const db = memory();
		const id = createCost(db, paper, photo);
		updateCost(db, id, paper, 'keep');
		expect(getReceipt(db, id)?.name).toBe('bon.jpg');

		const pdf: NewReceipt = {
			name: 'factuur.pdf',
			type: 'application/pdf',
			content: Buffer.from('%PDF-1.7 ...')
		};
		updateCost(db, id, paper, pdf);
		expect(getReceipt(db, id)).toEqual(pdf);
		expect(getCost(db, id)?.receipt?.type).toBe('application/pdf');

		updateCost(db, id, paper, 'remove');
		expect(getReceipt(db, id)).toBeUndefined();
		expect(getCost(db, id)?.receipt).toBeNull();
	});

	it('goes when the cost is removed', () => {
		const db = memory();
		const id = createCost(db, paper, photo);
		deleteCost(db, id);
		expect(getReceipt(db, id)).toBeUndefined();
		expect(db.prepare('SELECT COUNT(*) FROM cost_receipt').pluck().get()).toBe(0);
	});
});

describe('a file that comes in as a receipt', () => {
	const file = (content: BlobPart, name: string, type = '') => new File([content], name, { type });

	it('is not there when nothing was chosen', async () => {
		expect(await readReceipt(null)).toBeNull();
		expect(await readReceipt('')).toBeNull();
		expect(await readReceipt(file('', ''))).toBeNull();
	});

	it('is a photo or a PDF by what is in it, not by its name', async () => {
		expect(await readReceipt(file(jpeg, 'bon.jpg'))).toEqual(photo);
		expect(await readReceipt(file(jpeg, 'bon.pdf', 'application/pdf'))).toMatchObject({
			type: 'image/jpeg'
		});
		expect(await readReceipt(file('<script>alert(1)</script>', 'bon.jpg', 'image/jpeg'))).toBe(
			'wrong-type'
		);
	});

	it('cannot be larger than the limit', async () => {
		const large = new Uint8Array(MAX_RECEIPT_BYTES + 1);
		large.set(jpeg);
		expect(await readReceipt(file(large, 'bon.jpg'))).toBe('too-large');
	});

	it('keeps only a plain name', async () => {
		const read = async (name: string) => {
			const receipt = await readReceipt(file(jpeg, name));
			return receipt && typeof receipt !== 'string' ? receipt.name : receipt;
		};
		expect(await read('C:\\Users\\sam\\bon "mei".jpg')).toBe('bon mei.jpg');
		expect(await read('../../etc/passwd')).toBe('passwd');
		expect(await read('a\r\nSet-Cookie: x.jpg')).toBe('aSet-Cookie: x.jpg');
		expect((await read('x'.repeat(300) + '.jpg'))?.length).toBe(120);
	});
});
