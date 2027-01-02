<script lang="ts">
	import { pageTexts } from '#lib/i18n/page.ts';
	import { plainText } from '#lib/plain-text.ts';
	import SuggestField from './SuggestField.svelte';

	type Props = {
		clients: readonly { id: number; name: string }[];
		/** The id of the chosen client as text, or empty while none is chosen. */
		value: string;
		error?: string;
		/** The name the choice is sent under. */
		name?: string;
		label?: string;
		/** Told who was chosen, by id as text; empty while nobody is. */
		onchange?: (clientId: string) => void;
	};

	let { clients, value, error, name = 'clientId', label, onchange }: Props = $props();
	const t = $derived(pageTexts());

	const options = $derived(clients.map(({ id, name }) => ({ key: String(id), name })));
	const nameOf = (clientId: string) =>
		options.find((option) => option.key === clientId)?.name ?? '';

	// What is in the field: the name of the chosen client, or what is being typed.
	// svelte-ignore state_referenced_locally
	let chosen = $state(value);
	// svelte-ignore state_referenced_locally
	let typed = $state(nameOf(value));

	function choose(option: { key: string; name: string }) {
		chosen = option.key;
		typed = option.name;
		onchange?.(chosen);
	}

	/** Leaving the field with exactly one client that fits is the same as choosing it. */
	function leave(matches: readonly { key: string; name: string }[]) {
		if (chosen !== '' || plainText(typed) === '') return;
		const exact = options.filter((option) => plainText(option.name) === plainText(typed));
		const only = exact.length === 1 ? exact[0] : matches.length === 1 ? matches[0] : undefined;
		if (only) choose(only);
	}
</script>

<input type="hidden" {name} value={chosen} />
<SuggestField
	label={label ?? t.invoices.client}
	{options}
	text={typed}
	selected={chosen}
	placeholder={t.invoices.searchClient}
	none={t.invoices.noClientFound}
	{error}
	oninput={(text) => {
		typed = text;
		chosen = '';
		onchange?.('');
	}}
	onchoose={choose}
	onleave={leave}
/>
