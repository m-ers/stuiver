<script lang="ts">
	import { ArrowDown, ArrowUp, Paperclip, Search } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import Notice from '#lib/components/Notice.svelte';
	import {
		COST_SORT_KEYS,
		costListHref,
		costSortChange,
		type CostListQuery,
		type CostSortKey
	} from '#lib/cost-list.ts';
	import { formatDateShort } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());
	const c = $derived(t.costs.columns);
	const query = $derived(data.query);

	/** What is in the search field; the list follows a moment after the last key. */
	let typed = $state(untrack(() => data.query.q));
	let waiting: ReturnType<typeof setTimeout> | undefined;

	/** Shows the list with another choice, without leaving the field that was used. */
	function show(change: Partial<CostListQuery>) {
		clearTimeout(waiting);
		void goto(costListHref({ ...query, q: typed.trim() }, change), {
			replace: true,
			reset: false
		});
	}

	function search() {
		clearTimeout(waiting);
		waiting = setTimeout(() => show({}), 200);
	}
</script>

<svelte:head>
	<title>{t.costs.title} – Stuiver</title>
</svelte:head>

<div class="page-head">
	<h1>{t.costs.title}</h1>
	<a class="button" href="/costs/new">{t.costs.add}</a>
</div>

{#if data.done}
	<Notice kind="good"><p>{data.done === 'added' ? t.costs.added : t.costs.removed}</p></Notice>
{/if}

{#if data.total === 0}
	<p class="muted">{t.costs.none}</p>
{:else}
	<!-- Without scripts Enter in the search field sends the form, with all that was chosen. -->
	<form
		class="list-tools"
		method="GET"
		action="/costs"
		role="search"
		onsubmit={(event) => {
			event.preventDefault();
			show({});
		}}
	>
		<label class="search">
			<span class="sr">{t.costs.search}</span>
			<Search size={18} aria-hidden="true" />
			<input
				type="search"
				name="q"
				bind:value={typed}
				placeholder={t.costs.search}
				autocomplete="off"
				oninput={search}
			/>
		</label>
		<label class="pick sort">
			<span class="sr">{t.list.sortBy}</span>
			<select
				name="sort"
				value={query.sort ?? ''}
				onchange={(event) => {
					const key = event.currentTarget.value as CostSortKey | '';
					show(key === '' ? { sort: null } : costSortChange({ ...query, sort: null }, key));
				}}
			>
				<option value="">{t.list.sortUsual}</option>
				{#each COST_SORT_KEYS as key (key)}
					<option value={key}>{t.list.sortOn(c[key])}</option>
				{/each}
			</select>
		</label>
		{#if data.years.length > 1 || query.year !== null}
			<label class="pick">
				<span class="sr">{t.list.year}</span>
				<select
					name="year"
					value={query.year === null ? '' : String(query.year)}
					onchange={(event) => {
						const year = event.currentTarget.value;
						show({ year: year === '' ? null : Number(year) });
					}}
				>
					<option value="">{t.list.allYears}</option>
					{#each data.years as year (year)}
						<option value={String(year)}>{year}</option>
					{/each}
				</select>
			</label>
		{/if}
	</form>

	{#if data.costs.length === 0}
		<p class="muted">{t.costs.noneFound}</p>
	{:else}
		<!-- A table with a head where there is room; on a phone each cost is two lines. -->
		<div class="list">
			<div class="table">
				{#snippet head(key: CostSortKey)}
					<a
						class={[key, { sorted: query.sort === key }]}
						href={costListHref(query, costSortChange(query, key))}
						title={t.list.sortOn(c[key])}
						data-sveltekit-reset="false"
					>
						{c[key]}
						{#if query.sort === key}
							{#if query.direction === 'asc'}
								<ArrowUp size={14} aria-label={t.list.ascending} />
							{:else}
								<ArrowDown size={14} aria-label={t.list.descending} />
							{/if}
						{/if}
					</a>
				{/snippet}
				<div class="head">
					{@render head('date')}
					{@render head('supplier')}
					<span class="description">{c.description}</span>
					{@render head('category')}
					<span class="clip"></span>
					{@render head('amount')}
				</div>
				<ul>
					{#each data.costs as cost (cost.id)}
						<li>
							<a href="/costs/{cost.id}">
								<span class="supplier">{cost.supplier}</span>
								<span class="sub">
									<span class="date">{formatDateShort(cost.date, t.locale)}</span><span
										class="comma"
									>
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
							</a>
						</li>
					{/each}
				</ul>
				<div class="foot">
					<span class="count">{t.costs.count(data.costs.length)}</span>
					<span class="amount figures">{formatMoney(data.sum, t.locale)}</span>
				</div>
			</div>
		</div>
	{/if}
{/if}

<style>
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
			'sub clip';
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
	/* The total of what the list shows. */
	.foot {
		display: flex;
		justify-content: space-between;
		gap: 16px;
		padding: 12px 20px;
		border-top: 1px solid var(--rule);
		background: color-mix(in srgb, var(--paper) 60%, var(--surface));
	}
	.count {
		color: var(--muted);
	}

	@container list (min-width: 44rem) {
		.table {
			display: grid;
			grid-template-columns:
				max-content minmax(0, 1.2fr) minmax(0, 1.6fr) max-content
				max-content max-content;
			column-gap: 32px;
		}
		.head,
		.foot,
		ul,
		li,
		li a {
			display: grid;
			grid-template-columns: subgrid;
			grid-column: 1 / -1;
		}
		.head,
		.foot,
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
			gap: 0 32px;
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
		.foot {
			min-height: var(--row);
		}
		.foot .count {
			grid-column: 1 / 5;
		}
	}
	/* With room for a table its heads do the sorting; only a phone needs a field for it. */
	@container page (min-width: 46rem) {
		.sort {
			display: none;
		}
	}
</style>
