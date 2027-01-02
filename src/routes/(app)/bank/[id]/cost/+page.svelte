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
	<title>{t.bank.newCost} – Stuiver</title>
</svelte:head>

<a class="back" href="/bank/{data.id}">{t.bank.line}</a>
<CostForm
	title={t.bank.newCost}
	{values}
	{errors}
	schemes={data.schemes}
	suppliers={data.suppliers}
	today={data.today}
	known={data.known}
	back="/bank/{data.id}"
	fromBank
>
	{#if hasErrors}
		<Notice kind="serious"><p>{t.costs.checkFields}</p></Notice>
	{/if}
	{#if data.filed}
		<Notice kind="warn"><p>{t.vat.filedWarning}</p></Notice>
	{/if}
</CostForm>
