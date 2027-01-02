<script lang="ts">
	import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from '@lucide/svelte';
	import { afterNavigate } from '$app/navigation';
	import { yearOf, type IsoDate } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { ListPeriod } from '#lib/list-period.ts';
	import { periodKey } from '#lib/vat-period.ts';

	/*
	  Picks all periods, a year, a quarter or a month. Every choice is a link, so it ends up
	  in the address; it also opens without scripts.
	*/
	type Props = {
		value: ListPeriod;
		/** The years in which the list has something. */
		years: number[];
		today: IsoDate;
		/** The address of the list with this period. */
		href: (period: ListPeriod) => string;
	};
	let { value, years, today, href }: Props = $props();
	const t = $derived(pageTexts());
	const months = $derived(t.list.months.split(' '));

	/** The years to step through: from the first with something up to this one. */
	const known = $derived([...years, yearOf(today), ...(value ? [value.year] : [])]);
	const first = $derived(Math.min(...known));
	const last = $derived(Math.max(...known));

	/** The year whose quarters and months are shown; follows the choice until stepped. */
	let year = $derived(value?.year ?? yearOf(today));
	let root: HTMLDetailsElement | undefined = $state();

	const current = $derived(value && periodKey(value));

	// Only closes: the year stays as it is, or a link would change under the click on it.
	function close() {
		if (root) root.open = false;
	}

	afterNavigate(close);

	/** A click anywhere else puts the panel away. */
	function away(event: PointerEvent) {
		if (!root?.contains(event.target as Node)) close();
	}

	function escape(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !root?.open) return;
		close();
		root.querySelector('summary')?.focus();
	}
</script>

{#snippet choice(period: ListPeriod, label: string, name?: string)}
	{const key = $derived(period && periodKey(period))}
	<a
		href={href(period)}
		aria-label={name}
		aria-current={key === current ? 'true' : undefined}
		data-sveltekit-reset="false"
		onclick={() => {
			close();
			// The link is put away with the panel: the keyboard goes back to the button.
			root?.querySelector('summary')?.focus();
		}}
	>
		{label}
	</a>
{/snippet}

<svelte:window onkeydown={escape} />
<svelte:document onpointerdown={away} />

<!-- So that searching without scripts keeps the period. -->
{#if current}<input type="hidden" name="period" value={current} />{/if}
<details
	bind:this={root}
	ontoggle={() => {
		if (!root?.open) year = value?.year ?? yearOf(today);
	}}
	onfocusout={({ relatedTarget: to }) => {
		// Tabbing on puts it away too, so that it does not cover what has the keyboard.
		if (to && !root?.contains(to as Node)) close();
	}}
>
	<summary>
		<CalendarDays size={18} aria-hidden="true" />
		<span class="sr">{t.list.period}:</span>
		<span class="chosen">{value ? t.vat.periodName(value) : t.list.allPeriods}</span>
		<ChevronDown size={18} aria-hidden="true" />
	</summary>
	<div class="panel">
		<div class="year">
			<button
				type="button"
				aria-label={t.list.previousYear}
				title={t.list.previousYear}
				disabled={year <= first}
				onclick={() => year--}
			>
				<ChevronLeft size={18} aria-hidden="true" />
			</button>
			{@render choice({ year, unit: 'year', n: 1 }, t.list.wholeYear(year))}
			<button
				type="button"
				aria-label={t.list.nextYear}
				title={t.list.nextYear}
				disabled={year >= last}
				onclick={() => year++}
			>
				<ChevronRight size={18} aria-hidden="true" />
			</button>
		</div>
		<!-- A quarter on each line, followed by its three months. -->
		<div class="grid figures">
			{#each [1, 2, 3, 4] as quarter (quarter)}
				{const period = $derived({ year, unit: 'quarter' as const, n: quarter })}
				<span class="quarter">
					{@render choice(period, t.list.quarterShort(quarter), t.vat.periodName(period))}
				</span>
				{#each [2, 1, 0] as back (back)}
					{const month = $derived({ year, unit: 'month' as const, n: quarter * 3 - back })}
					{@render choice(month, months[month.n - 1]!, t.vat.periodName(month))}
				{/each}
			{/each}
		</div>
		<div class="all">{@render choice(null, t.list.allPeriods)}</div>
	</div>
</details>

<style>
	summary {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: var(--tap);
		padding: 0 10px 0 12px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background: var(--surface);
		list-style: none;
		white-space: nowrap;
		cursor: pointer;
		user-select: none;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary :global(svg) {
		flex: none;
		color: var(--muted);
	}
	.chosen::first-letter {
		text-transform: uppercase;
	}
	/* Hangs under the row of search and choices, at its right end: never off the screen. */
	.panel {
		position: absolute;
		top: calc(100% + 4px);
		right: 0;
		z-index: 5;
		display: grid;
		gap: 6px;
		width: 18.5rem;
		max-width: 100%;
		padding: 10px;
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: 0 10px 28px rgb(0 0 0 / 0.14);
	}
	.year {
		display: grid;
		grid-template-columns: var(--tap) 1fr var(--tap);
		gap: 4px;
		font-weight: 650;
	}
	.grid {
		display: grid;
		grid-template-columns: 1.3fr repeat(3, 1fr);
		gap: 4px;
		padding-block: 6px;
		border-block: 1px solid var(--rule);
	}
	.quarter {
		display: grid;
		font-weight: 650;
	}
	a,
	button {
		display: grid;
		place-items: center;
		min-height: var(--tap);
		border: 0;
		border-radius: calc(var(--radius) - 2px);
		background: none;
		color: var(--ink);
		font: inherit;
		text-decoration: none;
		cursor: pointer;
	}
	a:hover,
	button:hover:not(:disabled) {
		background: var(--paper);
	}
	a[aria-current],
	a[aria-current]:hover {
		background: var(--action);
		color: var(--action-ink);
		font-weight: 650;
	}
	button:disabled {
		color: var(--field-edge);
		cursor: default;
	}
</style>
