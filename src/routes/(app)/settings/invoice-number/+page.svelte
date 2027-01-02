<script lang="ts">
	import { enhance } from '$app/forms';
	import Notice from '#lib/components/Notice.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());
	const id = $props.id();
	let busy = $state(false);

	const series = $derived(data.series);
	const error = $derived(form?.error);
	/** Written as it stands in a number: "0038". */
	const padded = (sequence: number) => String(sequence).padStart(4, '0');
</script>

<svelte:head>
	<title>{t.invoiceNumber.title} – Stuiver</title>
</svelte:head>

<a class="back" href="/settings">{t.settings.title}</a>
<h1>{t.invoiceNumber.title}</h1>

{#if form?.saved}
	<Notice kind="good"><p>{t.invoiceNumber.saved(form.saved)}</p></Notice>
{/if}

<form
	class="form"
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
	<input type="hidden" name="year" value={series.year} />
	<div class="group">
		<p>{t.invoiceNumber.explanation}</p>
		<div class="field">
			<div class="number">
				<span class="figures" aria-hidden="true">{series.year}-</span>
				<!-- A new field after each answer of the server, so that it shows what was saved. -->
				{#key form}
					<input
						{id}
						name="next"
						class="figures"
						value={form?.value ?? padded(series.nextSequence)}
						inputmode="numeric"
						autocomplete="off"
						aria-label={t.invoiceNumber.title}
						aria-invalid={error ? 'true' : undefined}
						aria-describedby="{id}-hint{error ? ` ${id}-error` : ''}"
					/>
				{/key}
			</div>
			{#if error}<p class="error" id="{id}-error">{error}</p>{/if}
			<p class="hint" id="{id}-hint">
				{series.lastUsed
					? t.invoiceNumber.lastUsed(series.lastUsed)
					: t.invoiceNumber.noneUsed(series.year)}
			</p>
		</div>
		<Notice kind="warn"><p>{t.invoiceNumber.warning(series.year)}</p></Notice>
	</div>

	<button class="button" disabled={busy}>{t.save}</button>
</form>

<style>
	.field {
		display: grid;
		gap: 6px;
	}
	.hint {
		color: var(--muted);
		font-size: 0.9375rem;
	}
	.number {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 1.1875rem;
		font-weight: 650;
	}
	input {
		width: 7.5rem;
		min-height: var(--tap);
		padding: 0 14px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
	}
	input:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: 1px;
		border-radius: var(--radius);
	}
	input[aria-invalid='true'] {
		border-color: var(--serious);
		box-shadow: inset 0 0 0 1px var(--serious);
	}
	.error {
		color: var(--serious);
		font-size: 0.9375rem;
	}
</style>
