<script lang="ts">
	import { enhance } from '$app/forms';
	import Choice from '#lib/components/Choice.svelte';
	import Field from '#lib/components/Field.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { VAT_SCHEMES } from '#lib/company.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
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
	method="POST"
	novalidate
	{@attach enhance(() => {
		busy = true;
		return async ({ update }) => {
			await update({ reset: false });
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
			type="email"
			value={values.email}
			error={errors.email}
			autocomplete="email"
		/>
		<Field
			label={t.company.phone}
			name="phone"
			type="tel"
			value={values.phone}
			error={errors.phone}
			autocomplete="tel"
		/>
	</fieldset>

	<button class="button" disabled={busy}>{t.save}</button>
</form>

<style>
	.back {
		justify-self: start;
		margin-bottom: -12px;
		font-size: 0.9375rem;
	}
	.back::before {
		content: '‹ ';
	}
	form {
		display: grid;
		gap: 24px;
		justify-items: start;
	}
	.group {
		width: 100%;
		margin: 0;
		padding: 20px;
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
		background: var(--surface);
		display: grid;
		gap: 18px;
	}
	.group > legend {
		float: left;
		width: 100%;
		padding: 0;
		font-size: 1.1875rem;
		font-weight: 650;
	}
	.group > legend + :global(*) {
		clear: both;
	}
	.pair {
		display: grid;
		grid-template-columns: 9rem 1fr;
		gap: 12px;
		align-items: start;
	}
</style>
