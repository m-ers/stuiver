<script lang="ts">
	import CostForm from '#lib/components/CostForm.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());

	const values = $derived(form?.values ?? data.values);
	const errors = $derived(form?.errors ?? {});
	const hasErrors = $derived(Object.keys(errors).length > 0);
</script>

<svelte:head>
	<title>{t.costs.draftTitle} – Stuiver</title>
</svelte:head>

<a class="back" href="/costs">{t.costs.title}</a>
{#key data.id}
	<CostForm
		title={t.costs.draftTitle}
		{values}
		{errors}
		schemes={data.schemes}
		suppliers={data.suppliers}
		invoices={data.invoices}
		today={data.today}
		receipt={data.receipt}
		supplierWas={form?.supplierWas ?? data.values.supplier}
		back="/costs"
		draftable
		discardable
	>
		{#if hasErrors}
			<Notice kind="serious"><p>{t.costs.checkFields}</p></Notice>
		{:else}
			<p class="muted">{t.costs.draftExplained}</p>
		{/if}
	</CostForm>
{/key}
