<script lang="ts">
	import { enhance } from '$app/forms';
	import type { ClientFormErrors, ClientFormValues } from '#lib/client.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { showOutcome } from '#lib/show-outcome.ts';
	import Field from './Field.svelte';

	type Props = {
		values: ClientFormValues;
		errors: ClientFormErrors;
		/** The payment term of your own business, which applies when the field stays empty. */
		defaultPaymentTermDays: number;
	};
	let { values, errors, defaultPaymentTermDays }: Props = $props();
	let busy = $state(false);
	const t = $derived(pageTexts());
</script>

<!-- These are someone else's details, so the browser should not offer your own. -->
<form
	class="form"
	method="POST"
	novalidate
	{@attach enhance(() => {
		busy = true;
		return async ({ result, update }) => {
			await update({ reset: false });
			if (result.type === 'failure') await showOutcome();
			busy = false;
		};
	})}
>
	<fieldset class="group">
		<legend>{t.clients.client}</legend>
		<Field
			label={t.clients.name}
			name="name"
			value={values.name}
			error={errors.name}
			autocomplete="off"
			required
		/>
		<Field
			label={t.clients.contact}
			name="contact"
			note={t.optional}
			value={values.contact}
			error={errors.contact}
			autocomplete="off"
		/>
		<Field
			label={t.clients.email}
			name="email"
			note={t.optional}
			type="email"
			value={values.email}
			error={errors.email}
			autocomplete="off"
		/>
		<Field
			label={t.clients.phone}
			name="phone"
			note={t.optional}
			type="tel"
			value={values.phone}
			error={errors.phone}
			autocomplete="off"
		/>
	</fieldset>

	<fieldset class="group">
		<legend>{t.clients.addressGroup} <span class="note">{t.clients.forInvoices}</span></legend>
		<Field
			label={t.clients.address}
			name="address"
			value={values.address}
			error={errors.address}
			autocomplete="off"
		/>
		<div class="pair">
			<Field
				label={t.clients.postcode}
				name="postcode"
				value={values.postcode}
				error={errors.postcode}
				autocomplete="off"
				autocapitalize="characters"
				width="short"
			/>
			<Field
				label={t.clients.city}
				name="city"
				value={values.city}
				error={errors.city}
				autocomplete="off"
			/>
		</div>
	</fieldset>

	<fieldset class="group">
		<legend>{t.clients.business}</legend>
		<Field
			label={t.clients.kvk}
			name="kvk"
			note={t.optional}
			value={values.kvk}
			error={errors.kvk}
			inputmode="numeric"
			autocomplete="off"
			width="short"
		/>
		<Field
			label={t.clients.vatId}
			name="vatId"
			value={values.vatId}
			error={errors.vatId}
			autocomplete="off"
			autocapitalize="characters"
		/>
		<Field
			label={t.clients.paymentTermDays}
			name="paymentTermDays"
			note={t.optional}
			value={values.paymentTermDays}
			error={errors.paymentTermDays}
			hint={t.clients.paymentTermHint(defaultPaymentTermDays)}
			inputmode="numeric"
			autocomplete="off"
			width="short"
		/>
	</fieldset>

	<button class="button" disabled={busy}>{t.save}</button>
</form>

<style>
	.note {
		color: var(--muted);
		font-size: 1rem;
		font-weight: 400;
	}
</style>
