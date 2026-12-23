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
	<ul class="card rows">
		{#each data.clients as client (client.id)}
			<li>
				<a href="/clients/{client.id}">
					<span class="name">{client.name}</span>
					{#if client.city}<span class="value">{client.city}</span>{/if}
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
				</a>
			</li>
		{/each}
	</ul>
{/if}

<style>
	a:not(.button) {
		padding: 12px 0;
	}
	/* A long name wraps; the city keeps its place next to it. */
	.name {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.value {
		flex: none;
		max-width: 40%;
	}
</style>
