<script lang="ts">
	import InvoiceList from '#lib/components/InvoiceList.svelte';
	import OutstandingCard from '#lib/components/OutstandingCard.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());

	const filters = [
		{ show: 'all', href: '/invoices' },
		{ show: 'draft', href: '/invoices?show=draft' },
		{ show: 'open', href: '/invoices?show=open' },
		{ show: 'paid', href: '/invoices?show=paid' }
	] as const;
</script>

<svelte:head>
	<title>{t.invoices.title} – Stuiver</title>
</svelte:head>

<div class="page-head">
	<h1>{t.invoices.title}</h1>
	<a class="button" href="/invoices/new">{t.invoices.add}</a>
</div>

{#if data.total === 0}
	<p class="muted">{t.invoices.none}</p>
{:else}
	<OutstandingCard amount={data.outstanding} late={data.late} />

	<nav aria-label={t.invoices.filter}>
		{#each filters as { show, href } (show)}
			<a {href} aria-current={data.show === show ? 'page' : undefined}>
				{t.invoices.filters[show]}
			</a>
		{/each}
	</nav>

	{#if data.invoices.length === 0}
		<p class="muted">{t.invoices.noneHere}</p>
	{:else}
		<InvoiceList invoices={data.invoices} today={data.today} />
	{/if}
{/if}

<style>
	/* On a narrow phone the row scrolls sideways. The padding leaves room for the focus
	   ring, which would otherwise be cut off; the margin takes that room back. */
	nav {
		display: flex;
		gap: 6px;
		margin: -4px;
		padding: 4px;
		overflow-x: auto;
	}
	nav a {
		flex: none;
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0 14px;
		border: 1px solid var(--field-edge);
		border-radius: 999px;
		background: var(--surface);
		color: var(--ink);
		font-weight: 500;
		text-decoration: none;
	}
	nav a[aria-current] {
		border-color: var(--ink);
		background: var(--ink);
		color: var(--surface);
		font-weight: 700;
	}
</style>
