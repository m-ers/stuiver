<script lang="ts">
	import { pageTexts } from '#lib/i18n/page.ts';

	type Props = {
		clients: readonly { id: number; name: string }[];
		/** The id of the chosen client as text, or empty while none is chosen. */
		value: string;
		error?: string;
	};

	let { clients, value, error }: Props = $props();
	const t = $derived(pageTexts());
	const id = $props.id();

	const nameOf = (clientId: string) =>
		clients.find((client) => String(client.id) === clientId)?.name ?? '';

	// What is in the field: the name of the chosen client, or what is being typed.
	// svelte-ignore state_referenced_locally
	let chosen = $state(value);
	// svelte-ignore state_referenced_locally
	let typed = $state(nameOf(value));
	let open = $state(false);
	let active = $state(0);

	/** Without capitals and accents, so "cafe" finds "Café". */
	const plain = (text: string) =>
		text
			.normalize('NFD')
			.replace(/\p{Diacritic}/gu, '')
			.toLowerCase()
			.trim();

	// While a client is chosen the whole list is shown, to pick another one from.
	const matches = $derived(
		chosen !== '' || plain(typed) === ''
			? clients
			: clients.filter((client) => plain(client.name).includes(plain(typed)))
	);

	/** The client the arrow keys are on. */
	const current = $derived(matches[active]);

	function choose(client: { id: number; name: string }) {
		chosen = String(client.id);
		typed = client.name;
		open = false;
	}

	/** Opens the list with the chosen client marked, so Enter does not pick another one. */
	function show() {
		active = Math.max(
			0,
			matches.findIndex((client) => String(client.id) === chosen)
		);
		open = true;
	}

	function type(text: string) {
		typed = text;
		chosen = '';
		active = 0;
		open = true;
	}

	/** Leaving the field with exactly one client that fits is the same as choosing it. */
	function leave() {
		open = false;
		if (chosen !== '') return;
		const exact = clients.filter((client) => plain(client.name) === plain(typed));
		const only = exact.length === 1 ? exact[0] : matches.length === 1 ? matches[0] : undefined;
		if (only && plain(typed) !== '') choose(only);
	}

	function key(event: KeyboardEvent) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			if (!open) {
				show();
				return;
			}
			const step = event.key === 'ArrowDown' ? 1 : -1;
			active = (active + step + matches.length) % Math.max(matches.length, 1);
		} else if (event.key === 'Enter' && open && current) {
			// Enter picks the client; it does not send the form yet.
			event.preventDefault();
			choose(current);
		} else if (event.key === 'Escape' && open) {
			event.preventDefault();
			open = false;
		}
	}
</script>

<div class="picker">
	<label for={id}>{t.invoices.client}</label>
	<input type="hidden" name="clientId" value={chosen} />
	<input
		{id}
		type="text"
		role="combobox"
		autocomplete="off"
		autocapitalize="off"
		spellcheck="false"
		placeholder={t.invoices.searchClient}
		value={typed}
		aria-expanded={open}
		aria-controls="{id}-list"
		aria-autocomplete="list"
		aria-activedescendant={open && current ? `${id}-option-${current.id}` : undefined}
		aria-invalid={error ? 'true' : undefined}
		aria-describedby={error ? `${id}-error` : undefined}
		oninput={(event) => type(event.currentTarget.value)}
		onfocus={(event) => {
			event.currentTarget.select();
			show();
		}}
		onblur={leave}
		onkeydown={key}
	/>
	{#if open}
		<ul id="{id}-list" role="listbox" aria-label={t.invoices.client}>
			{#each matches as client, index (client.id)}
				<!-- The keyboard works through the field: the arrows and Enter are handled there. -->
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<li
					id="{id}-option-{client.id}"
					role="option"
					aria-selected={String(client.id) === chosen}
					class={{ active: index === active }}
					onpointerdown={(event) => {
						// The field keeps the keyboard, so the list stays until the choice is made.
						event.preventDefault();
					}}
					onclick={() => choose(client)}
					onpointermove={() => (active = index)}
				>
					{client.name}
				</li>
			{:else}
				<li class="none" role="presentation">{t.invoices.noClientFound}</li>
			{/each}
		</ul>
	{/if}
	{#if error}<p class="error" id="{id}-error">{error}</p>{/if}
</div>

<style>
	.picker {
		position: relative;
		display: grid;
		gap: 6px;
		min-width: 0;
	}
	label {
		font-weight: 600;
	}
	input[type='text'] {
		width: 100%;
		min-height: var(--tap);
		padding: 0 14px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		text-overflow: ellipsis;
	}
	input:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: 1px;
	}
	[aria-invalid='true'] {
		border-color: var(--serious);
		box-shadow: inset 0 0 0 1px var(--serious);
	}
	/* The matching clients, right under the field and over what follows. */
	ul {
		position: absolute;
		z-index: 4;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		max-height: 16rem;
		overflow-y: auto;
		margin: 0;
		padding: 6px;
		list-style: none;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.12);
	}
	li {
		display: flex;
		align-items: center;
		min-height: var(--tap);
		padding: 0 10px;
		border-radius: calc(var(--radius) - 4px);
		overflow-wrap: anywhere;
		cursor: pointer;
	}
	li.active {
		background: var(--paper);
	}
	li[aria-selected='true'] {
		font-weight: 650;
	}
	li.none {
		color: var(--muted);
		cursor: default;
	}
	.error {
		color: var(--serious);
		font-size: 0.9375rem;
	}
</style>
