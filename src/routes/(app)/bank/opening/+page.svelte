<script lang="ts">
	import { enhance } from '$app/forms';
	import DateField from '#lib/components/DateField.svelte';
	import Field from '#lib/components/Field.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());
</script>

<svelte:head>
	<title>{t.bank.opening} – Stuiver</title>
</svelte:head>

<a class="back" href="/bank">{t.bank.title}</a>
<h1>{t.bank.opening}</h1>

<form class="form" method="POST" action="?/save" novalidate {@attach enhance()}>
	<div class="group">
		<p>{t.bank.openingExplained}</p>
		<DateField
			label={t.bank.openingDate}
			name="date"
			value={form?.date ?? data.date}
			error={form?.errors.date}
			width="short"
			max={data.today}
			required
		/>
		<!-- No numeric keypad: that of a phone has no minus sign. -->
		<Field
			label={t.bank.openingAmount}
			name="amount"
			value={form?.amount ?? data.amount}
			error={form?.errors.amount}
			autocomplete="off"
			width="short"
			required
		/>
		<p class="muted">{t.bank.openingNegative}</p>
		{#if data.suggested}<p class="muted">{t.bank.openingSuggested}</p>{/if}
	</div>
	<div class="end">
		<button class="button">{t.save}</button>
		<a class="button quiet" href="/bank">{t.cancel}</a>
		{#if data.isSet}
			<button class="button quiet" formaction="?/remove">{t.bank.removeOpening}</button>
		{/if}
	</div>
</form>

<style>
	.end {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}
</style>
