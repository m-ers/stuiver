<script lang="ts">
	import { Search } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import InvoiceList from '#lib/components/InvoiceList.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import PeriodPicker from '#lib/components/PeriodPicker.svelte';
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
	<title>{t.invoices.title} – Stuiver</title>
</svelte:head>

<div class="page-head">
	<div class="beside">
		<h1>{t.invoices.title}</h1>
		{#if data.total > 0}
			<OutstandingCard amount={data.outstanding} late={data.late} />
		{/if}
	</div>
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
	<div class="list-bar">
		<nav class="tabs" aria-label={t.invoices.filter}>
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
			class="list-tools"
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
				<span class="sr">{t.list.sortBy}</span>
				<select
					name="sort"
					value={query.sort ?? ''}
					onchange={(event) => {
						const key = event.currentTarget.value as SortKey | '';
						show(key === '' ? { sort: null } : sortChange({ ...query, sort: null }, key));
					}}
				>
					<option value="">{t.list.sortUsual}</option>
					{#each SORT_KEYS as key (key)}
						<option value={key}>{t.list.sortOn(t.invoices.columns[key])}</option>
					{/each}
				</select>
			</label>
			<PeriodPicker
				value={query.period}
				years={data.years}
				today={data.today}
				href={(period) => listHref({ ...query, q: typed.trim() }, { period })}
			/>
		</form>
	</div>

	{#if data.invoices.length === 0}
		<p class="muted">{query.q === '' ? t.invoices.noneHere : t.invoices.noneFound}</p>
	{:else}
		<InvoiceList
			invoices={data.invoices}
			today={data.today}
			totals={data.totals}
			sort={{
				key: query.sort,
				direction: query.direction,
				href: (key) => listHref(query, sortChange(query, key))
			}}
		/>
	{/if}
{/if}

<style>
	/* With room for a table its heads do the sorting; only a phone needs a field for it. */
	@container page (min-width: 46rem) {
		.sort {
			display: none;
		}
	}
</style>
