<script lang="ts">
	import { ArrowDown, ArrowUp, Landmark, Paperclip } from '@lucide/svelte';
	import type { CostSortKey } from '#lib/cost-list.ts';
	import { costState, type Cost } from '#lib/cost.ts';
	import { formatDateShort, isIsoDate, type IsoDate } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { Totals } from '#lib/list-period.ts';
	import { formatMoney, parseMoney } from '#lib/money.ts';
	import type { CostDraft } from '#lib/server/cost-drafts.ts';
	import ListTotals from './ListTotals.svelte';

	type Props = {
		costs: Cost[];
		/** Unfinished ones, above the costs. */
		drafts?: CostDraft[];
		today: IsoDate;
		/** Leave the supplier's name out where every cost is of the same one. */
		showSupplier?: boolean;
		/** What the costs add up to, shown under the list. */
		totals?: Totals;
		/** Makes the heads of the columns sort the list. */
		sort?: {
			key: CostSortKey | null;
			direction: 'asc' | 'desc';
			href: (key: CostSortKey) => string;
		};
	};
	let { costs, drafts = [], today, showSupplier = true, totals, sort }: Props = $props();
	const t = $derived(pageTexts());
	const c = $derived(t.costs.columns);
</script>

<!-- A table with a head where there is room; on a phone each cost is two lines. -->
<div class={['list', { own: !showSupplier }]}>
	<div class="table">
		{#snippet head(key: CostSortKey)}
			{#if sort}
				<a
					class={[key, { sorted: sort.key === key }]}
					href={sort.href(key)}
					title={t.list.sortOn(c[key])}
					data-sveltekit-reset="false"
				>
					{c[key]}
					{#if sort.key === key}
						{#if sort.direction === 'asc'}
							<ArrowUp size={14} aria-label={t.list.ascending} />
						{:else}
							<ArrowDown size={14} aria-label={t.list.descending} />
						{/if}
					{/if}
				</a>
			{:else}
				<span class={key}>{c[key]}</span>
			{/if}
		{/snippet}
		<div class="head" aria-hidden={sort ? undefined : 'true'}>
			{@render head('date')}
			{@render head('supplier')}
			<span class="description">{c.description}</span>
			{@render head('category')}
			<span class="clip"></span>
			{@render head('amount')}
		</div>
		<ul>
			{#each drafts as draft (draft.id)}
				<li>
					<a href="/costs/drafts/{draft.id}">
						<span class="supplier">{draft.values.supplier || t.costs.noSupplier}</span>
						<span class="sub">
							<span class="date">
								{isIsoDate(draft.values.date) ? formatDateShort(draft.values.date, t.locale) : ''}
							</span><span class="comma">, </span>
							<span class="category">{t.costs.draftFinish}</span>
						</span>
						<span class="description">{draft.values.description}</span>
						<span class="clip">
							{#if draft.receipt}
								<Paperclip size={16} aria-label={t.costs.withReceipt} />
							{/if}
						</span>
						<span class="amount figures">
							{parseMoney(draft.values.total) === null
								? ''
								: formatMoney(parseMoney(draft.values.total)!, t.locale)}
						</span>
						<span class="state">
							<span class="badge draft">{t.costs.states.draft}</span>
						</span>
					</a>
				</li>
			{/each}
			{#each costs as cost (cost.id)}
				<li>
					<a href="/costs/{cost.id}">
						<span class="supplier">{cost.supplier}</span>
						<span class="sub">
							<span class="date">{formatDateShort(cost.date, t.locale)}</span><span class="comma">
								,
							</span>
							<span class="category">{t.costs.categories[cost.category]}</span>
						</span>
						<span class="description">{cost.description}</span>
						<span class="clip">
							{#if cost.receipt}
								<Paperclip size={16} aria-label={t.costs.withReceipt} />
							{/if}
						</span>
						<span class="amount figures">{formatMoney(cost.total, t.locale)}</span>
						<span class="state">
							<span class={['badge', costState(cost, today)]}>
								{t.costs.states[costState(cost, today)]}
							</span>
							{#if cost.bankLineId}
								<Landmark size={16} aria-label={t.costs.onBank} />
							{/if}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	</div>
	{#if totals}
		<ListTotals {totals} label={t.costs.count(totals.count)} />
	{/if}
</div>

<style>
	.state {
		grid-area: state;
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--muted);
	}
	.list {
		container: list / inline-size;
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
		background: var(--surface);
		overflow: hidden;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li + li {
		border-top: 1px solid var(--rule);
	}
	.head {
		display: none;
	}
	li a {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		grid-template-areas:
			'main amount'
			'sub clip'
			'state state';
		gap: 4px 16px;
		align-items: center;
		padding: 12px 20px;
		color: var(--ink);
		text-decoration: none;
	}
	li a:hover {
		background: color-mix(in srgb, var(--paper) 60%, var(--surface));
	}
	li a:focus-visible {
		outline-offset: -2px;
	}
	.supplier {
		grid-area: main;
		font-weight: 650;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.sub {
		grid-area: sub;
		color: var(--muted);
		font-size: 0.9375rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	li .description {
		display: none;
	}
	.clip {
		grid-area: clip;
		justify-self: end;
		display: grid;
		color: var(--muted);
	}
	.amount {
		grid-area: amount;
		justify-self: end;
		font-weight: 600;
		white-space: nowrap;
	}

	@container list (min-width: 44rem) {
		.table {
			display: grid;
			grid-template-columns:
				max-content minmax(0, 1.2fr) minmax(0, 1.6fr) max-content
				max-content max-content max-content;
			column-gap: 24px;
		}
		.head,
		ul,
		li,
		li a {
			display: grid;
			grid-template-columns: subgrid;
			grid-column: 1 / -1;
		}
		.head,
		li a {
			padding: 0 20px;
			align-items: center;
		}
		.head {
			min-height: 36px;
			border-bottom: 1px solid var(--rule);
			color: var(--muted);
			font-size: 0.875rem;
			font-weight: 600;
		}
		.head a {
			display: inline-flex;
			align-items: center;
			gap: 4px;
			align-self: stretch;
			color: inherit;
			text-decoration: none;
		}
		.head a:hover,
		.head a.sorted {
			color: var(--ink);
		}
		.head a.amount {
			justify-content: flex-end;
			font-weight: inherit;
		}
		li a {
			grid-template-areas: none;
			/* The same as the table, or the cells would not stand under their heads. */
			gap: 0 24px;
			min-height: var(--row);
		}
		.sub {
			display: contents;
		}
		.comma {
			display: none;
		}
		li .date {
			grid-column: 1;
			grid-row: 1;
			color: var(--ink);
			font-size: 1.0625rem;
		}
		.supplier {
			grid-area: auto;
			grid-column: 2;
			grid-row: 1;
		}
		li .description {
			display: block;
			grid-column: 3;
			grid-row: 1;
			color: var(--muted);
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.state {
			grid-area: auto;
			grid-column: 7;
			grid-row: 1;
		}
		li .category {
			grid-column: 4;
			grid-row: 1;
			color: var(--ink);
			font-size: 1.0625rem;
		}
		.clip {
			grid-area: auto;
			grid-column: 5;
			grid-row: 1;
		}
		.amount {
			grid-area: auto;
			grid-column: 6;
			grid-row: 1;
		}
	}
	/* On the page of the supplier every row is theirs: the date leads instead. */
	.own li .supplier {
		display: none;
	}
	.own li .date {
		grid-area: main;
		color: var(--ink);
		font-weight: 650;
	}
	.own li .sub {
		display: contents;
	}
	.own li .comma {
		display: none;
	}
	.own li .category {
		grid-area: sub;
		color: var(--muted);
		font-size: 0.9375rem;
	}
	@container list (min-width: 44rem) {
		/* The same columns as the list of all costs, without the one for the supplier. */
		.own .table {
			grid-template-columns:
				max-content minmax(0, 1fr) max-content
				max-content max-content max-content;
		}
		.own .head .supplier,
		.own li .supplier {
			display: none;
		}
		.own .head .clip {
			grid-column: 4;
		}
		.own .head .amount {
			grid-column: 5;
		}
		.own li .date {
			grid-area: auto;
			grid-column: 1;
			grid-row: 1;
			font-weight: 400;
		}
		.own li .description {
			grid-column: 2;
		}
		.own li .category {
			grid-area: auto;
			grid-column: 3;
			grid-row: 1;
			color: var(--ink);
			font-size: 1.0625rem;
		}
		.own li .clip {
			grid-column: 4;
		}
		.own li .amount {
			grid-column: 5;
		}
		.own li .state {
			grid-column: 6;
		}
	}
</style>
