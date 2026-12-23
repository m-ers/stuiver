import { arrangeCosts, readCostListQuery, yearsOfCosts } from '#lib/cost-list.ts';
import { texts } from '#lib/i18n/index.ts';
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
		sum: costs.reduce((sum, cost) => sum + cost.total, 0),
		query,
		years: yearsOfCosts(all),
		total: all.length
	};
};
