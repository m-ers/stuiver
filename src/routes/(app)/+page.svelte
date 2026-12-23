<script lang="ts">
	import InvoiceList from '#lib/components/InvoiceList.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import OutstandingCard from '#lib/components/OutstandingCard.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());
</script>

<svelte:head>
	<title>{t.overview.title} – Stuiver</title>
</svelte:head>

<h1>{data.name ? t.overview.greeting[data.partOfDay](data.name) : t.overview.title}</h1>

{#if !data.companyComplete}
	<Notice kind="warn">
		<p>{t.overview.companyIncomplete}</p>
		<p><a href="/settings/company">{t.overview.completeCompany}</a></p>
	</Notice>
{/if}

{#if data.recentInvoices.length > 0}
	<OutstandingCard amount={data.outstanding} late={data.late} />

	<section>
		<div class="page-head">
			<h2>{t.overview.recentInvoices}</h2>
			<a href="/invoices">{t.overview.allInvoices}</a>
		</div>
		<InvoiceList invoices={data.recentInvoices} today={data.today} />
		<a class="button" href="/invoices/new">{t.invoices.add}</a>
	</section>
{:else}
	<p class="muted">{t.overview.nothingYet}</p>
	<a class="button" href="/invoices/new">{t.invoices.add}</a>
{/if}

<style>
	section {
		display: grid;
		/* minmax(0, …): a long client name is cut off instead of widening the page. */
		grid-template-columns: minmax(0, 1fr);
		gap: 12px;
	}
	/* The button keeps its own width in the grid of the page. */
	.button {
		justify-self: start;
	}
</style>
