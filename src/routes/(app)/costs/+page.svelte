<script lang="ts">
	import { Search } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import CostList from '#lib/components/CostList.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import OutstandingCard from '#lib/components/OutstandingCard.svelte';
	import PeriodPicker from '#lib/components/PeriodPicker.svelte';
	import {
		COST_SHOWS,
		COST_SORT_KEYS,
		costListHref,
		costSortChange,
		type CostListQuery,
		type CostSortKey
	} from '#lib/cost-list.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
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

	// Going back or forward brings back what was searched for, so the field follows.
	afterNavigate(({ type }) => {
		if (type === 'popstate') typed = data.query.q;
	});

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
	<Notice kind="good">
		<p>
			{data.done === 'added'
				? t.costs.added
				: data.done === 'draft'
					? t.costs.draftSaved
					: t.costs.removed}
		</p>
	</Notice>
{/if}

{#if data.total === 0}
	<p class="muted">{t.costs.none}</p>
{:else}
	<!-- In the same place as on the invoices, so switching between the two moves nothing. -->
	<OutstandingCard label={t.costs.toPay} amount={data.owed.owed} late={data.owed.late} />
	<nav aria-label={t.costs.filter}>
		{#each [null, ...COST_SHOWS] as show (show)}
			<a
				href={costListHref(query, { show })}
				aria-current={query.show === show ? 'page' : undefined}
				data-sveltekit-reset="false"
			>
				{show === null ? t.costs.showAll : t.costs.states[show]}
			</a>
		{/each}
	</nav>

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
		{#if query.show}<input type="hidden" name="show" value={query.show} />{/if}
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
		<PeriodPicker
			value={query.period}
			years={data.years}
			today={data.today}
			href={(period) => costListHref({ ...query, q: typed.trim() }, { period })}
		/>
	</form>

	{#if data.costs.length === 0 && data.drafts.length === 0}
		<p class="muted">{t.costs.noneFound}</p>
	{:else}
		<CostList
			costs={data.costs}
			drafts={data.drafts}
			today={data.today}
			totals={data.totals}
			sort={{
				key: query.sort,
				direction: query.direction,
				href: (key) => costListHref(query, costSortChange(query, key))
			}}
		/>
	{/if}
{/if}

<style>
	/* The filters are tabs on one line; on a narrow phone the line scrolls sideways. */
	nav {
		display: flex;
		gap: 24px;
		border-bottom: 1px solid var(--rule);
		overflow-x: auto;
	}
	nav a {
		flex: none;
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		margin-bottom: -1px;
		border-bottom: 2px solid transparent;
		color: var(--muted);
		font-weight: 500;
		text-decoration: none;
	}
	nav a[aria-current] {
		border-bottom-color: var(--ink);
		color: var(--ink);
		font-weight: 650;
	}
	/* With room for a table its heads do the sorting; only a phone needs a field for it. */
	@container page (min-width: 46rem) {
		.sort {
			display: none;
		}
	}
</style>
