<script lang="ts">
	type Option = { value: string; label: string; description?: string };
	type Props = {
		legend: string;
		name: string;
		options: Option[];
		value: string;
		error?: string;
	};

	// One choice out of a few, each with a line of explanation.
	let { legend, name, options, value = $bindable(), error }: Props = $props();
	const id = $props.id();
</script>

<fieldset aria-describedby={error ? `${id}-error` : undefined}>
	<legend>{legend}</legend>
	{#each options as option (option.value)}
		<label>
			<input type="radio" {name} value={option.value} bind:group={value} />
			<span>
				<span class="label">{option.label}</span>
				{#if option.description}<span class="description">{option.description}</span>{/if}
			</span>
		</label>
	{/each}
	{#if error}<p class="error" id="{id}-error">{error}</p>{/if}
</fieldset>

<style>
	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
		display: grid;
		gap: 4px;
	}
	legend {
		padding: 0;
		margin-bottom: 6px;
		font-weight: 600;
	}
	label {
		display: flex;
		gap: 12px;
		align-items: flex-start;
		padding: 10px 12px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background: var(--surface);
		cursor: pointer;
	}
	label:has(input:checked) {
		border-color: var(--action);
		box-shadow: inset 0 0 0 1px var(--action);
	}
	input {
		flex: none;
		width: 20px;
		height: 20px;
		margin: 3px 0 0;
		accent-color: var(--action);
	}
	label > span {
		display: grid;
	}
	.label {
		font-weight: 600;
	}
	.description {
		color: var(--muted);
		font-size: 0.9375rem;
	}
	.error {
		color: var(--serious);
		font-size: 0.9375rem;
	}
</style>
