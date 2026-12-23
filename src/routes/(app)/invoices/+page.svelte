<script lang="ts">
	import { Search } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import InvoiceList from '#lib/components/InvoiceList.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import OutstandingCard from '#lib/components/OutstandingCard.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import {
		listHref,
		SHOWS,
		SORT_KEYS,
		sortChange,
		type ListQuery,
		type SortKey
	} from '#lib/invoice-list.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());
	const query = $derived(data.query);

	/** What is in the search field; the list follows a moment after the last key. */
	let typed = $state(untrack(() => data.query.q));
	let waiting: ReturnType<typeof setTimeout> | undefined;

	/** Shows the list with another choice, without leaving the field that was used. */
	function show(change: Partial<ListQuery>) {
		clearTimeout(waiting);
		void goto(listHref({ ...query, q: typed.trim() }, change), {
			// The page stays where it is and the field keeps the keyboard.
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
	<title>{t.invoices.title} – Stuiver</title>
</svelte:head>

<div class="page-head">
	<h1>{t.invoices.title}</h1>
	<a class="button" href="/invoices/new">{t.invoices.add}</a>
</div>

{#if data.removed}
	<Notice kind="good">
		<p>
			{data.removed === 'draft' ? t.invoices.draftRemoved : t.invoices.removed(data.removed)}
		</p>
	</Notice>
{/if}

{#if data.total === 0}
	<p class="muted">{t.invoices.none}</p>
{:else}
	<OutstandingCard amount={data.outstanding} late={data.late} />

	<nav aria-label={t.invoices.filter}>
		{#each SHOWS as tab (tab)}
			<a
				href={listHref(query, { show: tab })}
				aria-current={query.show === tab ? 'page' : undefined}
			>
				{t.invoices.filters[tab]}
			</a>
		{/each}
	</nav>

	<!-- Without scripts Enter in the search field sends the form, with all that was chosen. -->
	<form
		class="tools"
		method="GET"
		action="/invoices"
		role="search"
		onsubmit={(event) => {
			event.preventDefault();
			show({});
		}}
	>
		{#if query.show !== 'all'}<input type="hidden" name="show" value={query.show} />{/if}
		<label class="search">
			<span class="sr">{t.invoices.search}</span>
			<Search size={18} aria-hidden="true" />
			<input
				type="search"
				name="q"
				bind:value={typed}
				placeholder={t.invoices.search}
				autocomplete="off"
				oninput={search}
			/>
		</label>
		<label class="pick sort">
			<span class="sr">{t.invoices.sortBy}</span>
			<select
				name="sort"
				value={query.sort ?? ''}
				onchange={(event) => {
					const key = event.currentTarget.value as SortKey | '';
					show(key === '' ? { sort: null } : sortChange({ ...query, sort: null }, key));
				}}
			>
				<option value="">{t.invoices.sortUsual}</option>
				{#each SORT_KEYS as key (key)}
					<option value={key}>{t.invoices.sortOn(t.invoices.columns[key])}</option>
				{/each}
			</select>
		</label>
		{#if data.years.length > 1 || query.year !== null}
			<label class="pick">
				<span class="sr">{t.invoices.year}</span>
				<select
					name="year"
					value={query.year === null ? '' : String(query.year)}
					onchange={(event) => {
						const year = event.currentTarget.value;
						show({ year: year === '' ? null : Number(year) });
					}}
				>
					<option value="">{t.invoices.allYears}</option>
					{#each data.years as year (year)}
						<option value={String(year)}>{year}</option>
					{/each}
				</select>
			</label>
		{/if}
	</form>

	{#if data.invoices.length === 0}
		<p class="muted">{query.q === '' ? t.invoices.noneHere : t.invoices.noneFound}</p>
	{:else}
		<InvoiceList
			invoices={data.invoices}
			today={data.today}
			sort={{
				key: query.sort,
				direction: query.direction,
				href: (key) => listHref(query, sortChange(query, key))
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
	nav a:hover {
		color: var(--ink);
	}
	nav a:focus-visible {
		outline-offset: -2px;
	}
	nav a[aria-current] {
		border-bottom-color: var(--ink);
		color: var(--ink);
		font-weight: 650;
	}

	/* Searching on the left, the year on the right. */
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.search {
		position: relative;
		flex: 1 1 16rem;
		max-width: 26rem;
		margin-right: auto;
		color: var(--muted);
	}
	.search :global(svg) {
		position: absolute;
		top: 50%;
		left: 12px;
		translate: 0 -50%;
		pointer-events: none;
	}
	input,
	select {
		width: 100%;
		min-height: var(--tap);
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background-color: var(--surface);
		color: var(--ink);
		font: inherit;
	}
	input {
		padding: 0 12px 0 38px;
	}
	select {
		appearance: none;
		padding: 0 38px 0 12px;
		background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2356646a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m7 10 5 5 5-5'/%3E%3C/svg%3E");
		background-repeat: no-repeat;
		background-position: right 10px center;
		background-size: 22px;
	}
	@media (prefers-color-scheme: dark) {
		select {
			background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23a3aeb0' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m7 10 5 5 5-5'/%3E%3C/svg%3E");
		}
	}
	input:focus-visible,
	select:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: 1px;
	}
	.pick {
		flex: 0 1 auto;
	}
	/* With room for a table its heads do the sorting; only a phone needs a field for it. */
	@container page (min-width: 46rem) {
		.sort {
			display: none;
		}
	}
</style>
