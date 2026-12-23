import { error, redirect } from '@sveltejs/kit';
import { baseOf, isOwedHere, type Cost } from '#lib/cost.ts';
import { bankLineOfCost } from '#lib/server/bank.ts';
import { getCost, deleteCost } from '#lib/server/costs.ts';
import { getDb } from '#lib/server/db.ts';
import { parseId } from '#lib/server/params.ts';
import { isFiled } from '#lib/server/vat-returns.ts';
import type { Actions, PageServerLoad } from './$types';

/** The cost the address points to, or the "not found" page. */
function costFrom(param: string): Cost {
	const id = parseId(param);
	return (id !== null && getCost(getDb(), id)) || error(404);
}

export const load: PageServerLoad = ({ params }) => {
	const cost = costFrom(params.id);
	return {
		cost,
		base: baseOf(cost),
		owedHere: isOwedHere(cost.vat),
		filed: isFiled(getDb(), cost.date),
		bank: bankLineOfCost(getDb(), cost.id)
	};
};

export const actions: Actions = {
	delete: ({ params }) => {
		deleteCost(getDb(), costFrom(params.id).id);
		redirect(303, '/costs?done=removed');
	}
};
