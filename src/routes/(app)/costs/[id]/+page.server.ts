import { error, fail, redirect } from '@sveltejs/kit';
import {
	baseOf,
	burdenOf,
	hasDouble,
	hasSameNumber,
	isLate,
	isOwedHere,
	knownCosts,
	MAX_RECEIPT_BYTES,
	PAID_WITH,
	type Cost
} from '#lib/cost.ts';
import { latestWhenPast, parseDateInput, todayInTheNetherlands, yearOf } from '#lib/dates.ts';
import { depreciationSchedule, depreciationToDate } from '#lib/depreciation.ts';
import { texts } from '#lib/i18n/index.ts';
import { linesForCost } from '#lib/bank/match.ts';
import { bankLineOfCost, decide, listBankLines } from '#lib/server/bank.ts';
import {
	addReceipt,
	getCost,
	deleteCost,
	listCosts,
	readReceipt,
	setPaid
} from '#lib/server/costs.ts';
import { getDb } from '#lib/server/db.ts';
import { parseId } from '#lib/server/params.ts';
import { rulesFor } from '#lib/tax/rules/index.ts';
import { isFiled } from '#lib/server/vat-returns.ts';
import type { Actions, PageServerLoad } from './$types';

/** The cost the address points to, or the "not found" page. */
function costFrom(param: string): Cost {
	const id = parseId(param);
	return (id !== null && getCost(getDb(), id)) || error(404);
}

/** How a purchase is depreciated, or null for a cost that counts at once. */
function depreciationOf(cost: Cost) {
	if (!cost.depreciation) return null;
	const asset = { ...cost.depreciation, date: cost.date, cost: burdenOf(cost) };
	const done = depreciationToDate(asset, todayInTheNetherlands());
	const maxRate = rulesFor(yearOf(cost.date)).depreciation.maxRateBasisPoints;
	return {
		...cost.depreciation,
		cost: asset.cost,
		schedule: depreciationSchedule(asset),
		soFar: done.reduce((sum, year) => sum + year.amount, 0),
		bookValue: done.at(-1)?.bookValue ?? asset.cost,
		// Whether the yearly limit makes it take longer than the years of use.
		limit:
			(asset.cost - asset.residualValue) * 10_000 > asset.cost * maxRate * asset.years
				? maxRate / 100
				: null
	};
}

export const load: PageServerLoad = ({ params }) => {
	const cost = costFrom(params.id);
	return {
		cost,
		base: baseOf(cost),
		owedHere: isOwedHere(cost.vat),
		depreciation: depreciationOf(cost),
		filed: isFiled(getDb(), cost.date),
		double: hasDouble(cost, listCosts(getDb())),
		sameNumber: cost.invoice
			? hasSameNumber(cost.supplier, cost.invoice.number, knownCosts(listCosts(getDb())), cost.id)
			: false,
		late: isLate(cost, todayInTheNetherlands()),
		today: todayInTheNetherlands(),
		bank: bankLineOfCost(getDb(), cost.id),
		// Movements that nothing was said about yet, when this can have been paid by one.
		lines:
			cost.paidWith === 'business' && cost.bankLineId === undefined
				? linesForCost(
						{
							costId: cost.id,
							supplier: cost.supplier,
							description: cost.description,
							total: cost.total,
							date: cost.date,
							...(cost.invoice && {
								number: cost.invoice.number,
								until: cost.invoice.paidDate ?? cost.invoice.dueDate
							})
						},
						listBankLines(getDb()).filter((line) => line.kind === null)
					)
						.slice(0, 5)
						.map(({ id, date, name, description, amount }) => ({
							id,
							date,
							name,
							description,
							amount
						}))
				: []
	};
};

export const actions: Actions = {
	link: async ({ params, request, locals }) => {
		const cost = costFrom(params.id);
		const line = parseId(String((await request.formData()).get('line') ?? ''));
		// The same as choosing this cost on the bank screen, with the same checks.
		if (line === null || !decide(getDb(), line, { kind: 'cost', costId: cost.id }).ok) {
			return fail(400, { error: texts(locals.language).costs.linkFailed });
		}
		redirect(303, `/costs/${cost.id}`);
	},

	receipt: async ({ params, request, locals }) => {
		const cost = costFrom(params.id);
		const t = texts(locals.language).costs.invalid;
		const receipt = await readReceipt((await request.formData()).get('receipt'));
		if (receipt === null) return fail(400, { error: t.receiptMissing });
		if (receipt === 'wrong-type') return fail(400, { error: t.receiptWrongType });
		if (receipt === 'too-large') {
			return fail(400, { error: t.receiptTooLarge(MAX_RECEIPT_BYTES / 1024 / 1024) });
		}
		addReceipt(getDb(), cost.id, receipt);
		redirect(303, `/costs/${cost.id}`);
	},

	pay: async ({ params, request, locals }) => {
		const cost = costFrom(params.id);
		const t = texts(locals.language);
		const form = await request.formData();
		const today = todayInTheNetherlands();
		const typed = String(form.get('paidDate') ?? '');
		const date = parseDateInput(typed, today, latestWhenPast(today));
		const paidWith = PAID_WITH.find((one) => one === form.get('paidWith'));
		if (!date) return fail(400, { paidDate: typed, error: t.costs.invalid.date });
		if (date > today) return fail(400, { paidDate: typed, error: t.costs.invalid.dateInFuture });
		if (!paidWith) return fail(400, { paidDate: typed, error: t.costs.invalid.paidWith });
		setPaid(getDb(), cost.id, { date, with: paidWith });
		redirect(303, `/costs/${cost.id}`);
	},

	unpay: ({ params }) => {
		const cost = costFrom(params.id);
		setPaid(getDb(), cost.id, null);
		redirect(303, `/costs/${cost.id}`);
	},

	delete: ({ params }) => {
		deleteCost(getDb(), costFrom(params.id).id);
		redirect(303, '/costs?done=removed');
	}
};
