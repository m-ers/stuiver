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
	<title>{t.costs.edit} – Stuiver</title>
</svelte:head>

<a class="back" href="/costs/{data.id}">{data.supplier}</a>
<CostForm
	title={t.costs.edit}
	{values}
	{errors}
	schemes={data.schemes}
	saved={data.saved}
	suppliers={data.suppliers}
	today={data.today}
	invoices={data.invoices}
	costId={data.id}
	paidByBank={data.paidByBank}
	receipt={data.receipt}
	supplierWas={form?.supplierWas ?? data.values.supplier}
	back="/costs/{data.id}"
>
	{#if hasErrors}
		<Notice kind="serious"><p>{t.costs.checkFields}</p></Notice>
	{/if}
	{#if data.paidByBank}
		<Notice kind="warn"><p>{t.bank.costChangeUnlinks}</p></Notice>
	{/if}
</CostForm>
