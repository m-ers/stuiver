<script lang="ts">
	import { ArrowDown, ArrowUp, Search } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import OutstandingCard from '#lib/components/OutstandingCard.svelte';
	import { searchClients } from '#lib/client.ts';
	import {
		CONTACT_SORT_KEYS,
		contactListHref,
		contactSortChange,
		sortContacts,
		type ContactListQuery,
		type ContactSortKey
	} from '#lib/contact-list.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());
	const money = (cents: number) => formatMoney(cents, t.locale);
	const query = $derived(data.query);
	const columns = $derived({
		name: t.clients.name,
		receive: t.clients.receive,
		pay: t.clients.pay
	});

	/** What is in the search field; the list follows each key. */
	let typed = $state(untrack(() => data.query.q));
	let waiting: ReturnType<typeof setTimeout> | undefined;
	const found = $derived(sortContacts(searchClients(data.contacts, typed), query));

	// Going back or forward brings back what was searched for, so the field follows.
	afterNavigate(({ type }) => {
		if (type === 'popstate') typed = data.query.q;
	});

	/** Keeps what was chosen in the address, so that going back leads to the same list. */
	function show(change: Partial<ContactListQuery>) {
		clearTimeout(waiting);
		void goto(contactListHref({ ...query, q: typed.trim() }, change), {
			replace: true,
			reset: false
		});
	}

	function remember() {
		clearTimeout(waiting);
		waiting = setTimeout(() => show({}), 300);
	}
</script>

<svelte:head>
	<title>{t.clients.title} – Stuiver</title>
</svelte:head>

<div class="page-head">
	<h1>{t.clients.title}</h1>
	<a class="button" href="/contacts/new">{t.clients.add}</a>
</div>

{#if data.contacts.length === 0}
	<p class="muted">{t.clients.none}</p>
{:else}
	<!-- In the same place as on the invoices and the costs. -->
	<div class="standings">
		<OutstandingCard
			label={t.clients.receive}
			amount={data.receivable.outstanding}
			late={data.receivable.late}
		/>
		<OutstandingCard label={t.clients.pay} amount={data.payable.owed} late={data.payable.late} />
	</div>

	<!-- Without scripts Enter sends the form, and the page comes back with what was found. -->
	<form
		class="list-tools"
		method="GET"
		action="/contacts"
		role="search"
		onsubmit={(event) => {
			event.preventDefault();
			show({});
		}}
	>
		<label class="search">
			<span class="sr">{t.clients.search}</span>
			<Search size={18} aria-hidden="true" />
			<input
				type="search"
				name="q"
				bind:value={typed}
				placeholder={t.clients.search}
				autocomplete="off"
				oninput={remember}
			/>
		</label>
		<label class="pick sort">
			<span class="sr">{t.list.sortBy}</span>
			<select
				name="sort"
				value={query.sort === 'name' ? '' : (query.sort ?? '')}
				onchange={(event) => {
					const key = event.currentTarget.value as ContactSortKey | '';
					show(key === '' ? { sort: null } : contactSortChange({ ...query, sort: null }, key));
				}}
			>
				<!-- The usual order is by name. -->
				<option value="">{t.list.sortOn(columns.name)}</option>
				{#each CONTACT_SORT_KEYS.filter((key) => key !== 'name') as key (key)}
					<option value={key}>{t.list.sortOn(columns[key])}</option>
				{/each}
			</select>
		</label>
	</form>

	{#if found.length === 0}
		<p class="muted">{t.clients.noneFound}</p>
	{:else}
		<div class="list">
			<div class="table">
				{#snippet head(key: ContactSortKey)}
					<a
						class={[key, { sorted: query.sort === key }]}
						href={contactListHref({ ...query, q: typed.trim() }, contactSortChange(query, key))}
						title={t.list.sortOn(columns[key])}
						data-sveltekit-reset="false"
					>
						{columns[key]}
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
					{@render head('name')}
					{@render head('receive')}
					{@render head('pay')}
				</div>
				<ul>
					{#each found as contact (contact.id)}
						<li>
							<a href="/contacts/{contact.id}">
								<span class="who">
									<span class="name">{contact.name}</span>
									<span class="sub">
										{[contact.contact, contact.city].filter(Boolean).join(', ')}
									</span>
								</span>
								{@render owed('receive', contact.receive, contact.receiveLate)}
								{@render owed('pay', contact.pay, contact.payLate)}
							</a>
						</li>
					{/each}
				</ul>
			</div>
		</div>
	{/if}
{/if}

{#snippet owed(key: 'receive' | 'pay', amount: number, late: number)}
	<!-- Blank when there is nothing; a phone has no heads, so it names the amount itself. -->
	<span class={[key, 'figures', { late: late > 0 }]}>
		{#if amount !== 0}
			<span class="label">{columns[key]}</span>
			{money(amount)}
			{#if late > 0}<small>{t.clients.late}</small>{/if}
		{/if}
	</span>
{/snippet}

<style>
	.standings {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 40px;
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
		grid-template-columns: minmax(0, 1fr);
		/* On a phone the name has the line to itself, and what is owed stands under it. */
		grid-template-areas:
			'who'
			'receive'
			'pay';
		align-content: center;
		align-items: center;
		gap: 2px 16px;
		min-height: 60px;
		padding: 10px 20px;
		color: var(--ink);
		text-decoration: none;
	}
	li a:hover {
		background: color-mix(in srgb, var(--paper) 60%, var(--surface));
	}
	li a:focus-visible {
		outline-offset: -2px;
	}
	.who {
		display: grid;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.name {
		font-weight: 600;
	}
	.sub {
		color: var(--muted);
		font-size: 0.9375rem;
	}
	.who {
		grid-area: who;
	}
	li .receive,
	li .pay {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: baseline;
		gap: 0 8px;
		font-weight: 600;
		white-space: nowrap;
	}
	li .receive {
		grid-area: receive;
	}
	li .pay {
		grid-area: pay;
	}
	.label {
		color: var(--muted);
		font-size: 0.875rem;
		font-weight: 400;
	}
	.late {
		color: var(--serious);
	}

	@container list (min-width: 44rem) {
		.table {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(9rem, max-content) minmax(9rem, max-content);
			column-gap: 40px;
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
		}
		li a {
			grid-template-areas: none;
			min-height: var(--row);
			padding-block: 6px;
			gap: 0 40px;
		}
		.who,
		li .receive,
		li .pay {
			grid-area: auto;
			grid-row: 1;
		}
		.who {
			grid-column: 1;
		}
		li .receive {
			grid-column: 2;
		}
		li .pay {
			grid-column: 3;
		}
		li .label {
			display: none;
		}
		li .receive,
		li .pay {
			justify-content: flex-end;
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
			color: inherit;
			text-decoration: none;
		}
		.head a:hover,
		.head a.sorted {
			color: var(--ink);
		}
		.head .receive,
		.head .pay {
			justify-content: flex-end;
		}
	}
	/* With room for a table its heads do the sorting; only a phone needs a field for it. */
	@container page (min-width: 46rem) {
		.sort {
			display: none;
		}
	}
</style>
