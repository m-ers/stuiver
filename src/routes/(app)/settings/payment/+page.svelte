<script lang="ts">
	import { enhance } from '$app/forms';
	import { formatIban } from '#lib/validation.ts';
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
	<title>{t.settings.payment} – Stuiver</title>
</svelte:head>

<a class="back" href="/settings">{t.settings.title}</a>
<h1>{t.settings.payment}</h1>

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
	</div>

	<button class="button" disabled={busy}>{t.save}</button>
</form>
