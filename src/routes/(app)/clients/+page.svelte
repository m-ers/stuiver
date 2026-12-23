<script lang="ts">
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());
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
	<!-- A table with a head where there is room; on a phone the name with the city. -->
	<div class="list">
		<div class="table">
			<div class="head" aria-hidden="true">
				<span>{t.clients.name}</span>
				<span>{t.clients.contact}</span>
				<span>{t.clients.city}</span>
				<span>{t.clients.email}</span>
			</div>
			<ul>
				{#each data.clients as client (client.id)}
					<li>
						<a href="/clients/{client.id}">
							<span class="name">{client.name}</span>
							<span class="contact">{client.contact}</span>
							<span class="city">{client.city}</span>
							<span class="email">{client.email}</span>
						</a>
					</li>
				{/each}
			</ul>
		</div>
	</div>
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
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		min-height: 56px;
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
	/* A long name wraps; the city keeps its place next to it. */
	.name {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.city {
		flex: none;
		max-width: 40%;
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.contact,
	.email {
		display: none;
	}

	@container list (min-width: 44rem) {
		.table {
			display: grid;
			grid-template-columns: minmax(0, 2fr) minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1.6fr);
			column-gap: 32px;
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
			align-items: center;
			padding: 0 20px;
		}
		.head {
			min-height: 36px;
			border-bottom: 1px solid var(--rule);
			color: var(--muted);
			font-size: 0.875rem;
			font-weight: 600;
		}
		li a {
			gap: 0 32px;
			min-height: var(--row);
		}
		.name,
		.contact,
		.city,
		.email {
			display: block;
			max-width: none;
			color: var(--ink);
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
	}
</style>
