<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import PlusMinus from './PlusMinus.svelte';

	type Props = {
		label: string;
		name: string;
		/** A sentence that says what to change. Shown under the field. */
		error?: string;
		/** A word behind the label, in a lighter tone, such as "(optioneel)". */
		note?: string;
		/** One line of help, shown between the label and the field. */
		hint?: string;
		/** Narrow fields suit short values such as a postcode. */
		width?: 'full' | 'short';
		/** An amount that can be below zero. */
		signed?: boolean;
	} & Omit<HTMLInputAttributes, 'name'>;

	let { label, name, error, note, hint, width = 'full', signed, ...rest }: Props = $props();
	const id = $props.id();

	const describedBy = $derived(
		[hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined
	);
</script>

<div class={['field', { short: width === 'short' }]}>
	<label for={id}>
		{label}
		{#if note}<span class="note">{note}</span>{/if}
	</label>
	{#if hint}<p class="hint" id="{id}-hint">{hint}</p>{/if}
	<div class="box">
		<input
			{id}
			{name}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={describedBy}
			{...rest}
		/>
		{#if signed}<PlusMinus />{/if}
	</div>
	{#if error}
		<p class="error" id="{id}-error">
			<svg viewBox="0 0 20 20" aria-hidden="true">
				<circle cx="10" cy="10" r="9" />
				<path d="M10 5.5v5.5M10 14v.5" />
			</svg>
			{error}
		</p>
	{/if}
</div>

<style>
	.field {
		display: grid;
		gap: 6px;
	}
	.note {
		color: var(--muted);
		font-weight: 400;
	}
	.hint {
		color: var(--muted);
		font-size: 0.9375rem;
		margin-top: -4px;
	}
	.box {
		display: grid;
	}
	.box > :global(*) {
		grid-area: 1 / 1;
	}
	input {
		width: 100%;
		min-height: var(--tap);
		padding: 0 12px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
	}
	.short input {
		max-width: 11rem;
	}
	input:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: -1px;
		border-radius: var(--radius);
	}
	input[aria-invalid='true'] {
		border-color: var(--serious);
		box-shadow: inset 0 0 0 1px var(--serious);
	}
	.error {
		display: flex;
		gap: 6px;
		align-items: flex-start;
		color: var(--serious);
		font-size: 0.9375rem;
	}
	.error svg {
		flex: none;
		width: 18px;
		height: 18px;
		margin-top: 2px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
	}
</style>
