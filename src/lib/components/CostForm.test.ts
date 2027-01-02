import { render } from 'svelte/server';
import { expect, it, vi } from 'vitest';
import { emptyCostForm } from '#lib/cost.ts';
import { nl } from '#lib/i18n/nl.ts';
import { RULE_YEARS } from '#lib/tax/rules/index.ts';
import CostForm from './CostForm.svelte';

// Outside a page there is no language to read: the texts are the Dutch ones.
vi.mock('#lib/i18n/page.ts', () => ({ pageTexts: () => nl }));

// On 1 January of a year Stuiver has no figures of yet, last year's receipts still come in.
it('opens in a year without tax figures', () => {
	const today = `${RULE_YEARS.at(-1)! + 1}-01-02`;
	const { body } = render(CostForm, {
		props: {
			title: nl.costs.add,
			values: emptyCostForm(today),
			errors: {},
			schemes: [],
			suppliers: [],
			today,
			back: '/costs'
		}
	});
	expect(body).toContain(nl.costs.add);
	expect(body).toContain(`value="02-01-${today.slice(0, 4)}"`);
});
