<script lang="ts">
	import Choice from '#lib/components/Choice.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { THEMES } from '#lib/theme.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());
	let theme = $derived(data.theme);
	const options = $derived(THEMES.map((value) => ({ value, ...t.appearance.themes[value] })));
</script>

<svelte:head>
	<title>{t.appearance.title} – Stuiver</title>
</svelte:head>

<a class="back" href="/settings">{t.settings.title}</a>
<h1>{t.appearance.title}</h1>

<!-- Sent as a whole page, so that the new look is there at once. -->
<form class="form" method="POST">
	<div class="group">
		<Choice legend={t.appearance.title} name="theme" {options} bind:value={theme} />
		<p class="muted">{t.appearance.explained}</p>
	</div>
	<button class="button">{t.save}</button>
</form>
