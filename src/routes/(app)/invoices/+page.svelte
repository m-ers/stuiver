<script lang="ts">
	import InvoiceList from '#lib/components/InvoiceList.svelte';
	import Notice from '#lib/components/Notice.svelte';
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
</style>
