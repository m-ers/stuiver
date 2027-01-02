import { fail, redirect } from '@sveltejs/kit';
import { texts } from '#lib/i18n/index.ts';
import { candidates, decideAll, listBankLines, proposalsFor } from '#lib/server/bank.ts';
import { choicesFrom, choiceValue } from '#lib/server/bank-form.ts';
import { getDb } from '#lib/server/db.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const db = getDb();
	const open = listBankLines(db).filter((line) => line.kind === null);
	const proposals = proposalsFor(open, candidates(db));
	const rows = open.flatMap(({ id, date, name, description, amount }) => {
		const proposal = proposals.get(id);
		const choice = choiceValue(proposal);
		if (!proposal?.certain || !choice) return [];
		return [
			{
				/** What a tick sends: the line with what it is, as shown here. */
				value: `${id}=${choice}`,
				date,
				name,
				description,
				amount,
				...(proposal.kind === 'invoice'
					? { invoice: proposal.invoice, cost: null }
					: { invoice: null, cost: proposal.cost })
			}
		];
	});
	// None left is said on the page: a redirect on the way back in the browser would leave the
	// list at this address, where its forms do not work.
	return { rows };
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const choices = choicesFrom((await request.formData()).getAll('line'));
		if (choices.size === 0) return fail(400, { error: texts(locals.language).bank.tickOne });
		const { booked, refused } = decideAll(getDb(), choices);
		const query = new URLSearchParams({ done: 'confirmed', booked: String(booked) });
		for (const id of refused.slice(0, 20)) query.append('refused', String(id));
		redirect(303, `/bank?${query}`);
	}
};
