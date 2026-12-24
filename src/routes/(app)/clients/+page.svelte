<script lang="ts">
	import { Search } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { searchClients } from '#lib/client.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());
	const money = (cents: number) => formatMoney(cents, t.locale);

	/** What is in the search field; the list follows each key. */
	let typed = $state(untrack(() => data.q));
	let waiting: ReturnType<typeof setTimeout> | undefined;
	const found = $derived(searchClients(data.clients, typed));

	// Going back or forward brings back what was searched for, so the field follows.
	afterNavigate(({ type }) => {
		if (type === 'popstate') typed = data.q;
	});

	/** Keeps the search in the address, so that going back leads to the same list. */
	function remember() {
		clearTimeout(waiting);
		waiting = setTimeout(() => {
			const q = typed.trim();
			void goto(q ? `/clients?q=${encodeURIComponent(q)}` : '/clients', {
				replace: true,
				reset: false
			});
		}, 300);
	}
</script>

<svelte:head>
	<title>{t.clients.title} – Stuiver</title>
</svelte:head>

<div class="page-head">
	<h1>{t.clients.title}</h1>
	<a class="button" href="/clients/new">{t.clients.add}</a>
</div>

{#if data.clients.length === 0}
	<p class="muted">{t.clients.none}</p>
{:else}
	<!-- Without scripts Enter sends the form, and the page comes back with what was found. -->
	<form
		class="list-tools"
		method="GET"
		action="/clients"
		role="search"
		onsubmit={(event) => event.preventDefault()}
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
	</form>

	{#if found.length === 0}
		<p class="muted">{t.clients.noneFound}</p>
	{:else}
		<div class="list">
			<div class="table">
				<div class="head" aria-hidden="true">
					<span>{t.clients.name}</span>
					<span class="open">{t.clients.open}</span>
					<span class="revenue">{t.clients.revenue(data.year)}</span>
				</div>
				<ul>
					{#each found as client (client.id)}
						<li>
							<a href="/clients/{client.id}">
								<span class="who">
									<span class="name">{client.name}</span>
									<span class="sub">
										{[client.contact, client.city].filter(Boolean).join(', ')}
									</span>
								</span>
								<span class={['open', 'figures', { late: client.late > 0 }]}>
									{#if client.open > 0}
										<span class="sr">{t.clients.open}</span>
										{money(client.open)}
										{#if client.late > 0}<small>{t.clients.late}</small>{/if}
									{/if}
								</span>
								<span class="revenue figures">{money(client.revenue)}</span>
							</a>
						</li>
					{/each}
				</ul>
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
		align-items: center;
		gap: 16px;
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
	.open {
		display: grid;
		justify-items: end;
		font-weight: 600;
		white-space: nowrap;
	}
	.late {
		color: var(--serious);
	}
	li .revenue {
		display: none;
	}

	@container list (min-width: 44rem) {
		.table {
			display: grid;
			grid-template-columns: minmax(0, 1fr) max-content max-content;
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
			min-height: 56px;
			padding-block: 6px;
			gap: 0 40px;
		}
		.head {
			min-height: 36px;
			align-items: center;
			border-bottom: 1px solid var(--rule);
			color: var(--muted);
			font-size: 0.875rem;
			font-weight: 600;
		}
		.head .open,
		.head .revenue,
		li .revenue {
			display: block;
			text-align: right;
		}
	}
</style>
