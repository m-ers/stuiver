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
	const title = $derived(
		data.number === null
			? data.isCreditNote
				? t.invoices.editCredit
				: t.invoices.edit
			: data.isCreditNote
				? t.invoices.editIssuedCredit(data.number)
				: t.invoices.editIssued(data.number)
	);
	const backHref = $derived(`/invoices/${data.id}`);
	const backTitle = $derived(
		data.number === null
			? data.isCreditNote
				? t.invoices.creditDraftTitle
				: t.invoices.draftTitle
			: data.isCreditNote
				? t.invoices.creditTitle(data.number)
				: t.invoices.invoiceTitle(data.number)
	);
</script>

<svelte:head>
	<title>{title} – Stuiver</title>
</svelte:head>

<a class="back" href={backHref}>{backTitle}</a>
<h1>{title}</h1>

{#if errors.blocked}
	<Notice kind="serious">
		<div class="blocked">
			<p>{t.invoices.notSaved}</p>
			<ul>
				{#each errors.blocked as blocker, index (index)}
					<li>
						{blocker.text}
						{#if blocker.link}<a href={blocker.link.href}>{blocker.link.label}</a>{/if}
					</li>
				{/each}
			</ul>
		</div>
	</Notice>
{:else if hasFormErrors(errors)}
	<Notice kind="serious"><p>{t.invoices.checkFields}</p></Notice>
{:else if data.number !== null}
	<!-- The invoice has its number and may be with the client already. -->
	<Notice kind="warn"><p>{t.invoices.alreadyIssued}</p></Notice>
{/if}

<!-- A new form after each answer of the server, so that it shows what was sent. -->
{#key form}
	<InvoiceForm {values} {errors} context={data.context} {backHref} />
{/key}

<style>
	.blocked {
		display: grid;
		gap: 6px;
	}
	ul {
		margin: 0;
		padding-left: 1.2em;
	}
</style>
