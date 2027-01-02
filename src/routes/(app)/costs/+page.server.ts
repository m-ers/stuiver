import { arrangeCosts, readCostListQuery } from '#lib/cost-list.ts';
import { baseOf, hasDouble, owedTo } from '#lib/cost.ts';
import { todayInTheNetherlands } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { inPeriod, totalsOf, yearsOf } from '#lib/list-period.ts';
import { listDrafts } from '#lib/server/cost-drafts.ts';
import { listCosts } from '#lib/server/costs.ts';
import { getDb } from '#lib/server/db.ts';
import { parseId } from '#lib/server/params.ts';
import { isFiled } from '#lib/server/vat-returns.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url, locals }) => {
	const t = texts(locals.language);
	const query = readCostListQuery(url.searchParams);
	const all = listCosts(getDb());
	const today = todayInTheNetherlands();
	const costs = arrangeCosts(all, query, t.costs.categories, t.locale, today);

	// Drafts stand above the costs. They have no state but their own and count in no total.
	const drafts = listDrafts(getDb());
	const words = query.q.toLowerCase().split(/\s+/);
	const shownDrafts = drafts.filter(({ values }) => {
		const text = `${values.supplier} ${values.description} ${values.total}`.toLowerCase();
		return (
			(query.show === null || query.show === 'draft') &&
			inPeriod(values.date, query.period) &&
			words.every((word) => text.includes(word))
		);
	});

	// What just happened, to say so.
	const done = url.searchParams.get('done');
	const id = done === 'added' ? parseId(url.searchParams.get('id')) : null;
	const added = all.find((cost) => cost.id === id);
	const double = added !== undefined && hasDouble(added, all);
	const filed = added !== undefined && isFiled(getDb(), added.date);

	return {
		done: done === 'added' || done === 'removed' || done === 'draft' ? done : null,
		/** The cost that was just entered, when there is something to look at again. */
		look: added && (double || filed) ? { id: added.id, double, filed } : null,
		drafts: shownDrafts,
		costs,
		totals: totalsOf(costs, (cost) => ({ net: baseOf(cost), total: cost.total })),
		today,
		owed: owedTo(all, today),
		query,
		years: yearsOf(all.map((cost) => cost.date)),
		total: all.length + drafts.length
	};
};
