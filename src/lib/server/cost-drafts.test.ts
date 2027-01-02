import { describe, expect, it } from 'vitest';
import { emptyCostForm, type CostDetails } from '../cost.ts';
import { nl } from '../i18n/nl.ts';
import { candidates } from './bank.ts';
import {
	completeDraft,
	countDrafts,
	getDraft,
	getDraftReceipt,
	isEmptyDraft,
	saveDraft
} from './cost-drafts.ts';
import { getReceipt, listCosts, type NewReceipt } from './costs.ts';
import { openDatabase } from './db.ts';
import { costsCsv, exportYears } from './export.ts';
import { readBookings } from './ledger.ts';
import { listReturns } from './vat-returns.ts';

const values = {
	...emptyCostForm('2026-05-01'),
	supplier: 'Bruna',
	total: '121,00',
	category: 'office'
};
const photo: NewReceipt = {
	name: 'bon.jpg',
	type: 'image/jpeg',
	content: Buffer.from([0xff, 0xd8, 0xff, 1])
};
const cost: CostDetails = {
	date: '2026-05-01',
	supplier: 'Bruna',
	description: '',
	category: 'office',
	total: 12_100,
	vat: 'high',
	vatAmount: 2100,
	deductibleVat: 2100,
	paidWith: 'business'
};

describe('a draft of a cost', () => {
	it('counts nowhere', () => {
		const db = openDatabase(':memory:');
		const before = listReturns(db, '2026-06-01');
		saveDraft(db, null, values, photo);
		expect(countDrafts(db)).toBe(1);
		expect(listCosts(db)).toEqual([]);
		expect(readBookings(db)).toEqual([]);
		// The return only says that it is waiting; not one figure is different.
		expect(before.map((period) => period.costDrafts)).toEqual([0]);
		expect(listReturns(db, '2026-06-01')).toStrictEqual([{ ...before[0], costDrafts: 1 }]);
		expect(candidates(db).costs).toEqual([]);
		expect(exportYears(db)).toEqual([]);
		expect(costsCsv(db, 2026, nl)).not.toContain('Bruna');
	});

	it('can be only a photo, but not nothing', () => {
		const empty = emptyCostForm('2026-05-01');
		expect(isEmptyDraft(empty, false)).toBe(true);
		expect(isEmptyDraft(empty, true)).toBe(false);
		expect(isEmptyDraft({ ...empty, total: '12' }, false)).toBe(false);
	});

	it('keeps its receipt, and becomes a cost once', () => {
		const db = openDatabase(':memory:');
		const id = saveDraft(db, null, values, photo)!;
		saveDraft(db, id, { ...values, supplier: 'NS' }, 'keep');
		expect(getDraft(db, id)!.values.supplier).toBe('NS');
		expect(getDraftReceipt(db, id)!.content).toEqual(photo.content);
		const made = completeDraft(db, id, cost, 'keep')!;
		expect(getReceipt(db, made)!.content).toEqual(photo.content);
		expect(countDrafts(db)).toBe(0);
		expect(completeDraft(db, id, cost, 'keep')).toBeNull();
		expect(listCosts(db)).toHaveLength(1);
	});
});
