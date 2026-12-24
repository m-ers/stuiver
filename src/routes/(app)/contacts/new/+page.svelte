<script lang="ts">
	import ClientForm from '#lib/components/ClientForm.svelte';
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
	<title>{t.clients.add} – Stuiver</title>
</svelte:head>

<a class="back" href="/contacts">{t.clients.title}</a>
<h1>{t.clients.add}</h1>

{#if hasErrors}
	<Notice kind="serious"><p>{t.clients.checkFields}</p></Notice>
{/if}

<ClientForm {values} {errors} defaultPaymentTermDays={data.defaultPaymentTermDays} />
