<script lang="ts">
	import { enhance } from '$app/forms';
	import Choice from '#lib/components/Choice.svelte';
	import DateField from '#lib/components/DateField.svelte';
	import { VAT_PERIODS, VAT_SCHEMES } from '#lib/company.ts';
	import Field from '#lib/components/Field.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { showOutcome } from '#lib/show-outcome.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);
	const t = $derived(pageTexts());

	// After a submit the server's tidied values win; before that, what was saved.
	const values = $derived(form?.values ?? data.values);
	const errors = $derived(form?.errors ?? {});
	const hasErrors = $derived(Object.keys(errors).length > 0);

	let vatScheme = $derived(values.vatScheme);
	// Asked only for another scheme than the one that was saved.
	const changed = $derived(data.savedScheme !== null && vatScheme !== data.savedScheme);

	const vatSchemes = $derived(
		VAT_SCHEMES.map((scheme) => ({ value: scheme, ...t.vatSchemes[scheme] }))
	);
</script>

<svelte:head>
	<title>{t.company.vat} – Stuiver</title>
</svelte:head>

<a class="back" href="/settings">{t.settings.title}</a>
<h1>{t.company.vat}</h1>

{#if form?.saved}
	<Notice kind="good"><p>{t.company.saved}</p></Notice>
{:else if hasErrors}
	<Notice kind="serious"><p>{t.company.checkFields}</p></Notice>
{/if}

<form
	class="form"
	method="POST"
	novalidate
	{@attach enhance(() => {
		busy = true;
		return async ({ update }) => {
			await update({ reset: false });
			await showOutcome();
			busy = false;
		};
	})}
>
	<div class="group">
		<Choice
			legend={t.company.vatScheme}
			name="vatScheme"
			options={vatSchemes}
			bind:value={vatScheme}
			error={errors.vatScheme}
		/>
		{#if changed}
			<div class="since">
				<DateField
					label={t.company.vatSchemeSince}
					name="vatSchemeSince"
					value={values.vatSchemeSince}
					error={errors.vatSchemeSince}
					width="short"
					required
				/>
				<p class="muted">{t.company.vatSchemeSinceHint}</p>
			</div>
		{/if}
		<!-- Hidden and not left out: the choice is kept for when VAT is charged again. -->
		<div class={['period', { off: vatScheme !== 'standard' }]}>
			<label for="vat-period">{t.company.vatPeriod}</label>
			<select id="vat-period" name="vatPeriod" value={values.vatPeriod}>
				{#each VAT_PERIODS as period (period)}
					<option value={period}>{t.company.vatPeriods[period]}</option>
				{/each}
			</select>
			<p class="muted">{t.company.vatPeriodHint}</p>
		</div>
		<Field
			label={t.company.vatId}
			name="vatId"
			value={values.vatId}
			error={errors.vatId}
			hint={vatScheme === 'standard' ? t.company.vatIdHint : t.company.vatIdHintOptional}
			autocomplete="off"
			autocapitalize="characters"
		/>
	</div>

	<button class="button" disabled={busy}>{t.save}</button>
</form>

<style>
	.since {
		display: grid;
		gap: 6px;
	}
	.period {
		display: grid;
		gap: 6px;
		justify-items: start;
	}
	.period.off {
		display: none;
	}
	label {
		font-weight: 600;
	}
	select {
		min-height: var(--tap);
		min-width: 12rem;
		appearance: none;
		padding: 0 38px 0 14px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background-color: var(--surface);
		background-image: var(--select-arrow);
		background-repeat: no-repeat;
		background-position: right 10px center;
		background-size: 22px;
		color: var(--ink);
		font: inherit;
	}
</style>
