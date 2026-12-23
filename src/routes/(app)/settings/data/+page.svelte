<script lang="ts">
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());

	// The latest year, until another one is picked.
	let year = $derived(data.years[0]);
</script>

<svelte:head>
	<title>{t.dataExport.title} – Stuiver</title>
</svelte:head>

<a class="back" href="/settings">{t.settings.title}</a>
<h1>{t.dataExport.title}</h1>

<section class="card">
	<h2>{t.dataExport.heading}</h2>
	{#if year === undefined}
		<p class="muted">{t.dataExport.nothing}</p>
	{:else}
		<p>{t.dataExport.explanation}</p>
		<!-- The same list of years as above the invoices and the costs. -->
		<div class="list-tools">
			<label class="pick">
				<span class="sr">{t.dataExport.year}</span>
				<select bind:value={year}>
					{#each data.years as option (option)}
						<option value={option}>{option}</option>
					{/each}
				</select>
			</label>
		</div>
		<div class="actions">
			<a class="button quiet" href="/settings/data/invoices.csv?year={year}" download>
				{t.dataExport.invoicesCsv}
			</a>
			<a class="button quiet" href="/settings/data/costs.csv?year={year}" download>
				{t.dataExport.costsCsv}
			</a>
			<a class="button" href="/settings/data/year.zip?year={year}" download>
				{t.dataExport.everything}
			</a>
		</div>
	{/if}
</section>

<section class="card">
	<h2>{t.dataExport.backup}</h2>
	<p>{t.dataExport.backupExplanation}</p>
	<p class="muted">{t.dataExport.backupWarning} {t.dataExport.restoreExplanation}</p>
	<a class="button" href="/settings/data/backup" download>{t.dataExport.download}</a>
</section>

<style>
	section {
		display: grid;
		gap: 14px;
		justify-items: start;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}
</style>
