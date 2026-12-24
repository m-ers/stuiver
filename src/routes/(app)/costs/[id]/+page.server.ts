import { error, redirect } from '@sveltejs/kit';
import { baseOf, burdenOf, isOwedHere, type Cost, hasDouble } from '#lib/cost.ts';
import { todayInTheNetherlands, yearOf } from '#lib/dates.ts';
import { depreciationSchedule, depreciationToDate } from '#lib/depreciation.ts';
import { bankLineOfCost } from '#lib/server/bank.ts';
import { getCost, deleteCost, listCosts } from '#lib/server/costs.ts';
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
		bank: bankLineOfCost(getDb(), cost.id)
	};
};

export const actions: Actions = {
	delete: ({ params }) => {
		deleteCost(getDb(), costFrom(params.id).id);
		redirect(303, '/costs?done=removed');
	}
};
