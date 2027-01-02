<script lang="ts">
	import { plainText } from '#lib/plain-text.ts';

	/*
	  A text field with a list of names to pick from that narrows while typing. What a pick
	  means is up to the one who uses it: a client has to be one of the list, a supplier can
	  be a new name.
	*/
	type Option = { key: string; name: string };

	type Props = {
		label: string;
		options: readonly Option[];
		/** What is in the field. */
		text: string;
		/** The key of the option the text stands for, or empty. The whole list is then shown. */
		selected: string;
		/** The name the field is sent under, when the text itself is what is sent. */
		name?: string;
		/** A new name may be typed: nothing is marked until the arrow keys or a pointer do. */
		free?: boolean;
		/** Said when no name fits; without it the list is simply not there. */
		none?: string;
		placeholder?: string;
		required?: boolean;
		error?: string;
		oninput: (text: string) => void;
		onchoose: (option: Option) => void;
		/** The field was left; with the names that fitted what was typed. */
		onleave: (matches: readonly Option[]) => void;
	};

	let {
		label,
		options,
		text,
		selected,
		name,
		free = false,
		none,
		placeholder,
		required,
		error,
		oninput,
		onchoose,
		onleave
	}: Props = $props();
	const id = $props.id();

	// Without JavaScript this is a plain field, and is not announced as anything else.
	let live = $state(false);
	$effect(() => {
		live = true;
	});

	let open = $state(false);
	/** The option the arrow keys are on; -1 for none. */
	let active = $state(0);

	const matches = $derived(
		selected !== '' || plainText(text) === ''
			? options
			: options.filter((option) => plainText(option.name).includes(plainText(text)))
	);
	/** A new name that fits nothing, or a list that only says what is typed, is left out. */
	const shown = $derived(
		open &&
			(matches.length > 0 || none !== undefined) &&
			!(free && matches.length === 1 && matches[0]!.name === text.trim())
	);
	const current = $derived(shown ? matches[active] : undefined);

	/** Opens the list with the chosen option marked, so Enter does not pick another one. */
	function show() {
		const chosen = matches.findIndex((option) => option.key === selected);
		active = chosen >= 0 ? chosen : free ? -1 : 0;
		open = true;
	}

	function choose(option: Option) {
		open = false;
		onchoose(option);
	}

	function key(event: KeyboardEvent) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			if (!shown) {
				show();
				return;
			}
			const down = event.key === 'ArrowDown';
			const last = matches.length - 1;
			if (active < 0) active = down ? 0 : last;
			else active = (active + (down ? 1 : -1) + matches.length) % Math.max(matches.length, 1);
		} else if (event.key === 'Enter' && shown && (current || free)) {
			// Enter picks from the list, or keeps a new name; it does not send the form yet.
			event.preventDefault();
			if (current) choose(current);
			else open = false;
		} else if (event.key === 'Escape' && shown) {
			event.preventDefault();
			open = false;
		}
	}

	/** Keeps the option the arrow keys are on within sight. */
	const inSight = (on: boolean) => (node: HTMLElement) => {
		if (on) node.scrollIntoView({ block: 'nearest' });
	};
</script>

<div class="picker">
	<label for={id}>{label}</label>
	<div class="box">
		<input
			{id}
			{name}
			type="text"
			role={live ? 'combobox' : undefined}
			autocomplete="off"
			autocapitalize={free ? undefined : 'off'}
			spellcheck="false"
			{placeholder}
			{required}
			value={text}
			aria-expanded={live ? shown : undefined}
			aria-controls={live ? `${id}-list` : undefined}
			aria-autocomplete={live ? 'list' : undefined}
			aria-activedescendant={current ? `${id}-option-${active}` : undefined}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={error ? `${id}-error` : undefined}
			oninput={(event) => {
				active = free ? -1 : 0;
				open = true;
				oninput(event.currentTarget.value);
			}}
			onfocus={(event) => {
				if (!free) event.currentTarget.select();
				// After a failed save the field gets the focus: the list would cover what is wrong.
				if (!error) show();
			}}
			onclick={() => {
				if (!open) show();
			}}
			onblur={() => {
				open = false;
				onleave(matches);
			}}
			onkeydown={key}
		/>
		{#if shown}
			<!-- The field keeps the keyboard, so the list stays while it is scrolled or tapped. Some
			     browsers stop at a list that scrolls on the way to the next field: not at this one. -->
			<ul
				id="{id}-list"
				role="listbox"
				tabindex="-1"
				aria-label={label}
				onpointerdown={(event) => event.preventDefault()}
			>
				{#each matches as option, index (option.key)}
					<!-- The keyboard works through the field: the arrows and Enter are handled there. -->
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<li
						id="{id}-option-{index}"
						role="option"
						aria-selected={option.key === selected}
						class={{ active: index === active }}
						onclick={() => choose(option)}
						onpointermove={() => (active = index)}
						{@attach inSight(index === active)}
					>
						{option.name}
					</li>
				{:else}
					<li class="none" role="presentation">{none}</li>
				{/each}
			</ul>
		{/if}
	</div>
	{#if error}<p class="error" id="{id}-error">{error}</p>{/if}
</div>

<style>
	.picker {
		display: grid;
		gap: 6px;
		min-width: 0;
	}
	.box {
		position: relative;
		min-width: 0;
	}
	input[type='text'] {
		width: 100%;
		min-height: var(--tap);
		padding: 0 12px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		text-overflow: ellipsis;
	}
	input:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: -1px;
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
