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
	<title>{t.clients.edit} – Stuiver</title>
</svelte:head>

<a class="back" href="/contacts/{data.id}">{data.name}</a>
<h1>{t.clients.edit}</h1>

{#if hasErrors}
	<Notice kind="serious"><p>{t.clients.checkFields}</p></Notice>
{/if}

<ClientForm {values} {errors} defaultPaymentTermDays={data.defaultPaymentTermDays} />

<style>
	.back {
		overflow-wrap: anywhere;
	}
</style>
