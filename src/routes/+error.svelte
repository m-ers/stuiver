<script lang="ts">
	import { page } from '$app/state';
	import Mark from '#lib/components/Mark.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';

	const t = $derived(pageTexts());
	const missing = $derived(page.status === 404);
	const title = $derived(missing ? t.error.notFound : t.error.failed);
</script>

<svelte:head>
	<title>{title} – Stuiver</title>
</svelte:head>

<main>
	<Mark size={56} />
	<h1>{title}</h1>
	{#if !missing}
		<p>{t.error.failedHelp}</p>
	{/if}
	<a class="button" href="/">{t.error.toOverview}</a>
</main>

<style>
	main {
		min-height: 100dvh;
		display: grid;
		gap: 16px;
		align-content: center;
		justify-items: start;
		max-width: 26rem;
		margin: 0 auto;
		padding: 24px 20px;
	}
</style>
