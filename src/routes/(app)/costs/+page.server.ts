import { arrangeCosts, readCostListQuery } from '#lib/cost-list.ts';
import { baseOf } from '#lib/cost.ts';
import { todayInTheNetherlands } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { totalsOf, yearsOf } from '#lib/list-period.ts';
import { listCosts } from '#lib/server/costs.ts';
import { getDb } from '#lib/server/db.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url, locals }) => {
	const t = texts(locals.language);
	const query = readCostListQuery(url.searchParams);
	const all = listCosts(getDb());
	const costs = arrangeCosts(all, query, t.costs.categories, t.locale);

	// What just happened, to say so.
	const done = url.searchParams.get('done');

	return {
		done: done === 'added' || done === 'removed' ? done : null,
		costs,
		totals: totalsOf(costs, (cost) => ({ net: baseOf(cost), total: cost.total })),
		today: todayInTheNetherlands(),
		query,
		years: yearsOf(all.map((cost) => cost.date)),
		total: all.length
	};
};
