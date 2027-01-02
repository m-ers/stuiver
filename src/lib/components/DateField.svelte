<script lang="ts">
	import { Calendar, ChevronLeft, ChevronRight } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import {
		formatDate,
		formatDateInput,
		isIsoDate,
		latestWhenPast,
		parseDateInput,
		todayInTheNetherlands,
		type IsoDate
	} from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';

	/*
	  A date is typed as people write it, "23-12-2026", or picked from a small calendar.
	  The browser's own date field shows the date the way the computer is set up, which is
	  often the American way, and looks different in every browser.
	*/
	type Props = {
		label: string;
		name: string;
		/** The date as the form keeps it: "2026-12-23", or what was typed when that is no date. */
		value: string;
		error?: string;
		/** A word behind the label, in a lighter tone, such as "(optioneel)". */
		note?: string;
		width?: 'full' | 'short';
		required?: boolean;
		/** Days after this one cannot be picked. */
		max?: IsoDate;
		/** A day and month typed without a year never mean a day after this one. It follows from
		    `max` when left out; without either, the year is this year. */
		latest?: IsoDate;
		/** Told about each change, with the date or with the text that is no date. */
		onchange?: (value: string) => void;
	};

	let {
		label,
		name,
		value,
		error,
		note,
		width = 'full',
		required,
		max,
		latest = max && latestWhenPast(max),
		onchange
	}: Props = $props();
	const id = $props.id();
	const t = $derived(pageTexts());
	const today = todayInTheNetherlands();

	const shown = (date: string) => (isIsoDate(date) ? formatDateInput(date) : date);
	/** What is in the field. */
	let text = $state(untrack(() => shown(value)));
	/** The date that was typed, or the text itself when it is none. The form sends the text
	    as it stands, and the server reads it the same way, so it also works before the page
	    has come to life. */
	const sent = $derived(parseDateInput(text, today, latest) ?? text.trim());

	let open = $state(false);
	/** The month the calendar shows, as "2026-12". */
	let month = $state(today.slice(0, 7));
	let root: HTMLElement | undefined = $state();
	let input: HTMLInputElement | undefined = $state();
	let button: HTMLButtonElement | undefined = $state();

	function toggle() {
		if (!open) month = (isIsoDate(sent) ? sent : today).slice(0, 7);
		open = !open;
	}

	function step(months: number) {
		const [year, index] = month.split('-').map(Number) as [number, number];
		const next = new Date(Date.UTC(year, index - 1 + months, 1));
		month = next.toISOString().slice(0, 7);
	}

	function pick(date: IsoDate) {
		text = formatDateInput(date);
		open = false;
		onchange?.(date);
		// On a phone the field would bring up the number pad, while the date was just chosen.
		(matchMedia('(pointer: coarse)').matches ? button : input)?.focus();
	}

	/** Keeps the whole calendar in sight: from the right end of the field where it does not
	    fit from the left, and scrolled up from under the menu, also for a month of more weeks. */
	function keepInSight(calendar: HTMLElement) {
		void month;
		const place = () => {
			const margin = 16;
			const field = calendar.parentElement!.getBoundingClientRect();
			const width = calendar.offsetWidth;
			const fits = field.left + width <= document.documentElement.clientWidth - margin;
			const left = fits ? 0 : Math.max(margin - field.left, field.width - width);
			calendar.style.left = `${left}px`;
		};
		place();
		calendar.scrollIntoView({
			block: 'nearest',
			behavior: prefersReducedMotion.current ? 'auto' : 'smooth'
		});
		window.addEventListener('resize', place);
		return () => window.removeEventListener('resize', place);
	}

	/** The weeks of the month, from Monday; null where a day belongs to another month. */
	const weeks = $derived.by(() => {
		const [year, index] = month.split('-').map(Number) as [number, number];
		const before = (new Date(Date.UTC(year, index - 1, 1)).getUTCDay() + 6) % 7;
		const length = new Date(Date.UTC(year, index, 0)).getUTCDate();
		const cells: (IsoDate | null)[] = Array.from({ length: before }, () => null);
		for (let day = 1; day <= length; day++) cells.push(`${month}-${String(day).padStart(2, '0')}`);
		while (cells.length % 7) cells.push(null);
		return Array.from({ length: cells.length / 7 }, (_, week) =>
			cells.slice(week * 7, week * 7 + 7)
		);
	});
	const monthName = $derived(
		new Intl.DateTimeFormat(t.locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
			new Date(`${month}-01T00:00:00Z`)
		)
	);
	// 1 January 2024 was a Monday.
	const weekdays = $derived(
		Array.from({ length: 7 }, (_, day) =>
			new Intl.DateTimeFormat(t.locale, { weekday: 'short', timeZone: 'UTC' }).format(
				new Date(Date.UTC(2024, 0, 1 + day))
			)
		)
	);

	// A click anywhere else puts the calendar away.
	$effect(() => {
		if (!open) return;
		const away = (event: PointerEvent) => {
			if (!root?.contains(event.target as Node)) open = false;
		};
		document.addEventListener('pointerdown', away);
		return () => document.removeEventListener('pointerdown', away);
	});
</script>

<div
	class={['field', { short: width === 'short' }]}
	bind:this={root}
	onkeydown={(event) => {
		if (event.key === 'Escape' && open) {
			event.stopPropagation();
			open = false;
			input?.focus();
		}
	}}
	onfocusout={({ relatedTarget: to }) => {
		// Tabbing on puts it away too, so that it does not cover what has the keyboard.
		if (to && !root?.contains(to as Node)) open = false;
	}}
	role="presentation"
>
	<label for={id}>
		{label}
		{#if note}<span class="note">{note}</span>{/if}
	</label>
	<div class="box">
		<input
			{id}
			{name}
			bind:this={input}
			bind:value={text}
			class="figures"
			inputmode="numeric"
			autocomplete="off"
			placeholder={t.dates.placeholder}
			{required}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={error ? `${id}-error` : undefined}
			oninput={() => onchange?.(sent)}
			onblur={() => (text = shown(sent))}
		/>
		<button
			type="button"
			bind:this={button}
			class="toggle"
			aria-label={t.dates.openCalendar}
			title={t.dates.openCalendar}
			aria-expanded={open}
			onclick={toggle}
		>
			<Calendar size={18} aria-hidden="true" />
		</button>
		{#if open}
			<div class="calendar" role="group" aria-label={monthName} {@attach keepInSight}>
				<div class="month">
					<button
						type="button"
						aria-label={t.dates.previousMonth}
						title={t.dates.previousMonth}
						onclick={() => step(-1)}
					>
						<ChevronLeft size={18} aria-hidden="true" />
					</button>
					<span aria-live="polite">{monthName}</span>
					<button
						type="button"
						aria-label={t.dates.nextMonth}
						title={t.dates.nextMonth}
						onclick={() => step(1)}
					>
						<ChevronRight size={18} aria-hidden="true" />
					</button>
				</div>
				<div class="days">
					{#each weekdays as weekday (weekday)}
						<span class="weekday" aria-hidden="true">{weekday}</span>
					{/each}
					{#each weeks as week, index (index)}
						{#each week as day, column (column)}
							{#if day}
								<button
									type="button"
									class={['day figures', { today: day === today }]}
									aria-label={formatDate(day, t.locale)}
									aria-pressed={day === sent}
									disabled={max !== undefined && day > max}
									onclick={() => pick(day)}
								>
									{Number(day.slice(8))}
								</button>
							{:else}
								<span></span>
							{/if}
						{/each}
					{/each}
				</div>
			</div>
		{/if}
	</div>
	{#if error}
		<p class="error" id="{id}-error">{error}</p>
	{/if}
</div>

<style>
	.field {
		position: relative;
		display: grid;
		gap: 6px;
	}
	.note {
		color: var(--muted);
		font-weight: 400;
	}
	.box {
		position: relative;
	}
	.short .box {
		max-width: 11rem;
	}
	.box input {
		width: 100%;
		min-height: var(--tap);
		padding: 0 calc(var(--tap) + 4px) 0 12px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
	}
	.box input:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: -1px;
	}
	.box input[aria-invalid='true'] {
		border-color: var(--serious);
		box-shadow: inset 0 0 0 1px var(--serious);
	}
	button {
		display: grid;
		place-items: center;
		border: 0;
		border-radius: calc(var(--radius) - 2px);
		background: none;
		color: var(--muted);
		font: inherit;
		cursor: pointer;
	}
	button:hover:not(:disabled) {
		background: var(--paper);
		color: var(--ink);
	}
	button:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: 1px;
	}
	.toggle {
		position: absolute;
		inset: 2px 2px 2px auto;
		width: calc(var(--tap) - 4px);
	}

	.calendar {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		z-index: 5;
		/* Never less than seven days of 34px need. */
		width: max(18.5rem, 272px);
		max-width: calc(100vw - 32px);
		/* On a phone the menu lies over the end of the page. */
		scroll-margin-bottom: calc(var(--tap) + 24px + env(safe-area-inset-bottom));
		padding: 10px;
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: 0 10px 28px rgb(0 0 0 / 0.14);
	}
	.month {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-bottom: 6px;
		font-weight: 600;
	}
	.month span::first-letter {
		text-transform: uppercase;
	}
	.month button {
		width: 36px;
		height: 36px;
	}
	.days {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 2px;
	}
	.weekday {
		padding: 4px 0;
		color: var(--muted);
		font-size: 0.8125rem;
		text-align: center;
	}
	.day {
		aspect-ratio: 1;
		min-height: 34px;
		color: var(--ink);
	}
	.day.today {
		box-shadow: inset 0 0 0 1px var(--field-edge);
	}
	.day[aria-pressed='true'],
	.day[aria-pressed='true']:hover {
		background: var(--action);
		color: var(--action-ink);
		font-weight: 650;
	}
	.day:disabled {
		color: var(--field-edge);
		cursor: default;
	}
	.error {
		color: var(--serious);
		font-size: 0.9375rem;
	}
</style>
