<script lang="ts">
	import InvoiceForm from '#lib/components/InvoiceForm.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { hasFormErrors } from '#lib/invoice.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());

	const values = $derived(form?.values ?? data.values);
	const errors = $derived(form?.errors ?? { line: [] });
</script>

<svelte:head>
	<title>{t.invoices.add} – Stuiver</title>
</svelte:head>

<a class="back" href={data.backHref}>{t.invoices.title}</a>

{#if data.context.clients.length === 0}
	<h1>{t.invoices.add}</h1>
	<p>{t.invoices.needsClient}</p>
	<a class="button" href="/contacts/new?for=invoice">{t.clients.add}</a>
{:else}
	<!-- A new form after each answer of the server, so that it shows what was sent. -->
	{#key form}
		<InvoiceForm
			title={t.invoices.add}
			{values}
			{errors}
			context={data.context}
			backHref={data.backHref}
		>
			{#if hasFormErrors(errors)}
				<Notice kind="serious"><p>{t.invoices.checkFields}</p></Notice>
			{/if}
		</InvoiceForm>
	{/key}
{/if}

<style>
	.button {
		justify-self: start;
	}
</style>
