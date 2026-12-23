<script lang="ts">
	import Notice from '#lib/components/Notice.svelte';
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

<p class="muted">{t.overview.nothingYet}</p>
