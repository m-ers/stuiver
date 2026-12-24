<script lang="ts">
	import { enhance } from '$app/forms';
	import Choice from '#lib/components/Choice.svelte';
	import DateField from '#lib/components/DateField.svelte';
	import Field from '#lib/components/Field.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { VAT_PERIODS, VAT_SCHEMES } from '#lib/company.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { showOutcome } from '#lib/show-outcome.ts';
	import { formatIban } from '#lib/validation.ts';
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
	<title>{t.company.title} – Stuiver</title>
</svelte:head>

<a class="back" href="/settings">{t.settings.title}</a>
<h1>{t.company.title}</h1>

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
	<fieldset class="group">
		<legend>{t.company.business}</legend>
		<Field
			label={t.company.name}
			name="name"
			value={values.name}
			error={errors.name}
			autocomplete="organization"
			required
		/>
		<Field
			label={t.company.address}
			name="address"
			value={values.address}
			error={errors.address}
			autocomplete="street-address"
		/>
		<div class="pair">
			<Field
				label={t.company.postcode}
				name="postcode"
				value={values.postcode}
				error={errors.postcode}
				autocomplete="postal-code"
				autocapitalize="characters"
				width="short"
			/>
			<Field
				label={t.company.city}
				name="city"
				value={values.city}
				error={errors.city}
				autocomplete="address-level2"
			/>
		</div>
		<Field
			label={t.company.kvk}
			name="kvk"
			value={values.kvk}
			error={errors.kvk}
			inputmode="numeric"
			autocomplete="off"
			width="short"
		/>
	</fieldset>

	<fieldset class="group">
		<legend>{t.company.vat}</legend>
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
	</fieldset>

	<fieldset class="group">
		<legend>{t.company.bank}</legend>
		<Field
			label={t.company.iban}
			name="iban"
			value={formatIban(values.iban)}
			error={errors.iban}
			autocomplete="off"
			autocapitalize="characters"
		/>
		<Field
			label={t.company.accountHolder}
			name="accountHolder"
			note={t.optional}
			value={values.accountHolder}
			error={errors.accountHolder}
			autocomplete="off"
		/>
	</fieldset>

	<fieldset class="group">
		<legend>{t.company.invoices}</legend>
		<Field
			label={t.company.paymentTermDays}
			name="paymentTermDays"
			value={values.paymentTermDays}
			error={errors.paymentTermDays}
			inputmode="numeric"
			autocomplete="off"
			width="short"
			required
		/>
	</fieldset>

	<fieldset class="group">
		<legend>{t.company.contact}</legend>
		<Field
			label={t.company.email}
			name="email"
			note={t.optional}
			type="email"
			value={values.email}
			error={errors.email}
			autocomplete="email"
		/>
		<Field
			label={t.company.phone}
			name="phone"
			note={t.optional}
			type="tel"
			value={values.phone}
			error={errors.phone}
			autocomplete="tel"
		/>
	</fieldset>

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
		background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2356646a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m7 10 5 5 5-5'/%3E%3C/svg%3E");
		background-repeat: no-repeat;
		background-position: right 10px center;
		background-size: 22px;
		color: var(--ink);
		font: inherit;
	}
	@media (prefers-color-scheme: dark) {
		select {
			background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23a3aeb0' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m7 10 5 5 5-5'/%3E%3C/svg%3E");
		}
	}
</style>
