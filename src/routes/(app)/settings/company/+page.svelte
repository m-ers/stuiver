<script lang="ts">
	import { enhance } from '$app/forms';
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
	<div class="group">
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
	</div>

	<button class="button" disabled={busy}>{t.save}</button>
</form>
