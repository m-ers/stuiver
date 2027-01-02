<script lang="ts">
	import DateField from '#lib/components/DateField.svelte';
	import ClientPicker from '#lib/components/ClientPicker.svelte';
	import { CalendarRange, GripVertical, Plus, Trash2 } from '@lucide/svelte';
	import type { Snippet } from 'svelte';
	import {
		addDays,
		formatDateInput,
		isIsoDate,
		todayInTheNetherlands,
		yearOf
	} from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { periodText, totalLines } from '#lib/invoice-document.ts';
	import {
		amountOf,
		deliveryDateOf,
		emptyLine,
		latestWithoutYear,
		MAX_LINES,
		totalsOf,
		vatChoices,
		type InvoiceFormContext,
		type InvoiceFormErrors,
		type InvoiceFormValues,
		type LineErrors,
		type LineItem,
		type LineValues
	} from '#lib/invoice.ts';
	import { formatMoney, parseMoney } from '#lib/money.ts';
	import { parseQuantity } from '#lib/quantity.ts';
	import { hasRules, rulesFor } from '#lib/tax/rules/index.ts';
	import { isSaleVat, vatRateOf } from '#lib/tax/vat.ts';
	import { parsePeriod, periodDates, periodKey, periodOf, type Period } from '#lib/vat-period.ts';
	import { typedWork } from '#lib/typed-work.svelte.ts';
	import { schemeOn } from '#lib/vat-scheme.ts';
	import Field from './Field.svelte';
	import TypedWork from './TypedWork.svelte';
	import Notice from './Notice.svelte';
	import PlusMinus from './PlusMinus.svelte';

	type Props = {
		/** What is being made or changed, as the title of the screen. */
		title: string;
		/** What went wrong, between the title and the sheet. */
		children?: Snippet;
		values: InvoiceFormValues;
		errors: InvoiceFormErrors;
		context: InvoiceFormContext;
		/** Where "back" leads: the screen this form was opened from. */
		backHref: string;
	};
	let { title, children, values, errors, context, backHref }: Props = $props();
	const t = $derived(pageTexts());
	const id = $props.id();
	const work = typedWork();

	/*
	  The form keeps its own copy of what is typed, so that lines can be added and the
	  amounts follow along. Whoever shows this form makes a new one after each answer of
	  the server (with a key block): the copy and the errors then match again.
	*/
	// `filled` counts the quick choices, so that the date fields show what was chosen.
	type Line = LineValues & {
		key: number;
		errors: LineErrors;
		filled: number;
		/** The period box was opened by hand. */
		open?: boolean;
	};
	const start = () => ({
		invoiceDate: values.invoiceDate,
		deliveryDate: values.deliveryDate,
		lines: values.lines.map((line, index): Line => ({
			...line,
			key: index,
			filled: 0,
			errors: errors.line[index] ?? {}
		}))
	});
	let lines = $state(start().lines);
	let invoiceDate = $state(start().invoiceDate);
	let deliveryDate = $state(start().deliveryDate);
	const latest = latestWithoutYear(todayInTheNetherlands());
	let nextKey = lines.length;
	/** For what only works with JavaScript. */
	let scripted = $state(false);
	$effect(() => {
		scripted = true;
	});
	let listElement: HTMLOListElement | undefined = $state();

	/** The client the invoice is for, by id as text. */
	// svelte-ignore state_referenced_locally
	let clientId = $state(values.clientId);
	const client = $derived(context.clients.find(({ id }) => String(id) === clientId));
	/** The day to pay by, as it will stand on the invoice. */
	const dueDate = $derived(
		client && !context.isCreditNote && isIsoDate(invoiceDate)
			? formatDateInput(addDays(invoiceDate, client.termDays))
			: null
	);

	/** With a period on every line the delivery date follows from them: the latest end. */
	const followed = $derived(
		deliveryDateOf(
			lines.map((line) => {
				const from = line.periodFrom || line.periodTo;
				const to = line.periodTo || from;
				return from && to && isIsoDate(from) && isIsoDate(to) ? { period: { from, to } } : {};
			}),
			''
		)
	);

	/** The kinds of VAT on offer: those of the scheme on the day of supply, as typed. */
	const allowedVat = $derived.by(() => {
		const supplied = [followed, deliveryDate, invoiceDate].find(isIsoDate);
		return context.schemes && supplied
			? vatChoices(schemeOn(context.schemes, supplied))
			: context.allowedVat;
	});
	const defaultVat = $derived(allowedVat[0]!);
	/** What a line shows and sends. What was chosen is kept for when the date changes back. */
	const shownVat = (kind: string) => allowedVat.find((one) => one === kind) ?? defaultVat;
	if (lines.length === 0) addLine(false);

	function addLine(focus = true) {
		lines.push({ ...emptyLine(defaultVat), key: nextKey++, errors: {}, filled: 0 });
		if (focus) {
			// The new line is on the screen after this turn: then typing can start.
			queueMicrotask(() =>
				listElement?.querySelector<HTMLElement>('li:last-child textarea')?.focus()
			);
		}
	}

	/** The line that is being dragged to another place, by its key. */
	let dragged = $state<number | null>(null);

	function moveLine(from: number, to: number) {
		if (to < 0 || to >= lines.length || to === from) return;
		lines.splice(to, 0, ...lines.splice(from, 1));
	}

	/**
	 * Dragging by the grip: the line changes places with a neighbour as soon as the pointer
	 * is past the middle of it, so the list shows at once where the line will land.
	 */
	function drag(event: PointerEvent, key: number) {
		if (event.button !== 0) return;
		event.preventDefault();
		dragged = key;
		const move = ({ clientY, buttons }: PointerEvent) => {
			// Let go outside the window: that was never seen, so the drag ends here.
			if (buttons === 0) return drop();
			const items = [...(listElement?.children ?? [])];
			const from = lines.findIndex((line) => line.key === key);
			const middle = (item: Element | undefined) => {
				const box = item?.getBoundingClientRect();
				return box ? box.top + box.height / 2 : null;
			};
			const above = middle(items[from - 1]);
			const below = middle(items[from + 1]);
			if (above !== null && clientY < above) moveLine(from, from - 1);
			else if (below !== null && clientY > below) moveLine(from, from + 1);
		};
		const drop = () => {
			dragged = null;
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', drop);
			window.removeEventListener('pointercancel', drop);
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', drop);
		window.addEventListener('pointercancel', drop);
	}

	/** With the keyboard: the arrows move the line while the grip has the focus. */
	function nudge(event: KeyboardEvent, key: number) {
		const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
		if (!by) return;
		event.preventDefault();
		const from = lines.findIndex((line) => line.key === key);
		moveLine(from, from + by);
		const grip = event.currentTarget as HTMLElement;
		queueMicrotask(() => grip.focus());
	}

	function removeLine(key: number) {
		const index = lines.findIndex((line) => line.key === key);
		lines.splice(index, 1);
		// Keep the keyboard where it was: on the line that took its place, or the last one.
		queueMicrotask(() => {
			const items = listElement?.querySelectorAll<HTMLElement>('li textarea');
			items?.[Math.min(index, items.length - 1)]?.focus();
		});
	}

	/**
	 * The VAT rates that are used: those of the year of the invoice date. A credit note
	 * keeps the rates of the invoice it corrects.
	 */
	const rulesYear = $derived(
		!context.isCreditNote && isIsoDate(invoiceDate) && hasRules(yearOf(invoiceDate))
			? yearOf(invoiceDate)
			: context.rulesYear
	);
	const vatLabel = (kind: string) =>
		isSaleVat(kind) ? t.invoices.vatChoice[kind](vatRateOf(kind, rulesFor(rulesYear)) ?? 0) : kind;

	/** Enter in a figure goes on with the next line, and makes one after the last. */
	function onwards(event: KeyboardEvent, index: number) {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		if (index === lines.length - 1) {
			if (lines.length < MAX_LINES) addLine();
		} else {
			listElement?.children[index + 1]?.querySelector<HTMLElement>('textarea')?.focus();
		}
	}

	/**
	 * The number that stands there is replaced by what is typed, not added to. A click puts the
	 * cursor in it after the field got the keyboard, so the first click selects it once more.
	 */
	let entered: HTMLInputElement | null = null;
	function enter({ currentTarget }: { currentTarget: HTMLInputElement }) {
		currentTarget.select();
		entered = currentTarget;
	}
	function click({ currentTarget }: { currentTarget: HTMLInputElement }) {
		const { selectionStart, selectionEnd } = currentTarget;
		if (entered === currentTarget && selectionStart === selectionEnd) currentTarget.select();
		entered = null;
	}

	/** A line as numbers, or null while it cannot be read as such yet. */
	function itemOf(line: LineValues): LineItem | null {
		const quantity = parseQuantity(line.quantity);
		const unitPrice = parseMoney(line.unitPrice);
		const vat = shownVat(line.vat);
		if (quantity === null || unitPrice === null || !isSaleVat(vat)) return null;
		// Beyond this the sum is no longer exact; the server refuses such a line anyway.
		if (!Number.isSafeInteger(quantity * unitPrice)) return null;
		return { description: line.description, quantity, unitPrice, vat };
	}
	const money = (cents: number) => formatMoney(cents, t.locale);
	const amountText = (line: LineValues) => {
		const item = itemOf(line);
		return item ? money(amountOf(item)) : '';
	};
	const totals = $derived(
		totalLines(
			totalsOf(
				lines.map(itemOf).filter((item) => item !== null),
				`${rulesYear}-01-01`
			),
			t
		)
	);

	/** The months, quarters and years around the invoice date, to choose a period from. */
	const periodChoices = $derived.by(() => {
		const around = isIsoDate(invoiceDate) ? invoiceDate : todayInTheNetherlands();
		const year = yearOf(around);
		const month = Number(around.slice(5, 7));
		const span = (from: number, to: number) =>
			Array.from({ length: to - from + 1 }, (_, i) => from + i);
		/** The period `step` months, or quarters, from that of the invoice date. */
		const near = (unit: 'month' | 'quarter', step: number) => {
			const count = unit === 'month' ? 12 : 4;
			const at = year * count + periodOf(around, unit).n - 1 + step;
			return { year: Math.floor(at / count), unit, n: (((at % count) + count) % count) + 1 };
		};
		const monthName = new Intl.DateTimeFormat(t.locale, {
			month: 'long',
			year: 'numeric',
			timeZone: 'UTC'
		});
		const option = (period: Period) => ({
			key: periodKey(period),
			label:
				period.unit === 'month'
					? monthName.format(new Date(`${periodDates(period).from}T00:00:00Z`))
					: period.unit === 'quarter'
						? t.vat.periodName(period)
						: String(period.year)
		});
		return [
			{
				label: t.overview.lengths.month,
				options: span(-month - 11, 12).map((step) => option(near('month', step)))
			},
			{
				label: t.overview.lengths.quarter,
				options: span(-6, 4).map((step) => option(near('quarter', step)))
			},
			{
				label: t.overview.lengths.year,
				options: span(year - 1, year + 5).map((one) => option({ year: one, unit: 'year', n: 1 }))
			}
		];
	});

	function choosePeriod(line: Line, key: string) {
		const period = parsePeriod(key);
		if (!period) return;
		const { from, to } = periodDates(period);
		line.periodFrom = from;
		line.periodTo = to;
		line.filled++;
	}

	/** The period of this line, on the lines under it too. */
	function copyPeriodDown(index: number) {
		const { periodFrom, periodTo } = lines[index]!;
		for (const line of lines.slice(index + 1)) {
			line.periodFrom = periodFrom;
			line.periodTo = periodTo;
			line.filled++;
		}
	}

	const periodOpen = (line: Line) =>
		line.open ?? Boolean(line.errors.periodFrom || line.errors.periodTo);

	/** What the closed control of a line says: its period, once it can be read as one. */
	function periodLabel(line: LineValues) {
		const from = line.periodFrom || line.periodTo;
		const to = line.periodTo || from;
		return from && to && isIsoDate(from) && isIsoDate(to) && from <= to
			? periodText({ from, to }, t)
			: t.invoices.period;
	}

	/** Makes a description field as tall as its text. */
	function fit(area: HTMLTextAreaElement) {
		area.style.height = 'auto';
		area.style.height = `${area.scrollHeight + 2}px`;
	}
</script>

<form class="work" method="POST" novalidate {@attach work.form}>
	{#if context.revision !== null}
		<input type="hidden" name="revision" value={context.revision} />
	{/if}
	<h1>{title}</h1>
	{@render children?.()}

	<!-- Laid out as the invoice itself: the client and the facts, the lines, the totals. -->
	<div class="sheet" inert={work.busy}>
		<div class="parties">
			<div class="client">
				{#if context.isCreditNote}
					<input type="hidden" name="clientId" value={values.clientId} />
					<div class="field">
						<span class="label">{t.invoices.client}</span>
						<p class="name">{client?.name}</p>
					</div>
				{:else}
					<ClientPicker
						clients={context.clients}
						value={values.clientId}
						error={errors.clientId}
						onchange={(chosen) => (clientId = chosen)}
					/>
				{/if}
				{#if client && client.address.length > 0}
					<div class="address">
						{#each client.address as line, index (index)}<p>{line}</p>{/each}
					</div>
				{/if}
			</div>

			<div class="facts-form">
				<DateField
					label={t.invoices.invoiceDate}
					name="invoiceDate"
					value={invoiceDate}
					onchange={(value) => (invoiceDate = value)}
					{latest}
					error={errors.invoiceDate}
					required
				/>
				{#if followed}
					<div class="field">
						<span class="label">{t.invoices.deliveryDate}</span>
						<p class="followed figures">{formatDateInput(followed)}</p>
						<!-- What was typed stays, for when a line loses its period. -->
						<input type="hidden" name="deliveryDate" value={deliveryDate} />
					</div>
				{:else}
					<DateField
						label={t.invoices.deliveryDate}
						name="deliveryDate"
						value={deliveryDate}
						onchange={(value) => (deliveryDate = value)}
						{latest}
						error={errors.deliveryDate}
						note={t.optional}
					/>
				{/if}
				{#if dueDate}
					<div class="field">
						<span class="label">{t.invoices.dueDate}</span>
						<p class="followed figures">{dueDate}</p>
					</div>
				{/if}
				<Field
					label={t.invoices.reference}
					name="reference"
					value={values.reference}
					error={errors.reference}
					note={t.optional}
					autocomplete="off"
				/>
			</div>
		</div>

		<section class={['lines', { 'with-vat': allowedVat.length > 1 }]} aria-labelledby="{id}-lines">
			<div class="intro">
				<h2 id="{id}-lines">{t.invoices.lines}</h2>
				{#if allowedVat.length > 1}<p class="muted">{t.invoices.pricesExVat}</p>{/if}
			</div>
			{#if errors.lines}<p class="error wrong" id="{id}-lines-error">{errors.lines}</p>{/if}

			<!-- Each field is named itself, for who does not see the table. -->
			<div class="columns" aria-hidden="true">
				<span class="description">{t.invoices.description}</span>
				<span class="quantity">{t.invoices.quantity}</span>
				<span class="price">
					{t.invoices.unitPrice}
					{#if allowedVat.length > 1}<small>{t.invoices.exVat}</small>{/if}
				</span>
				{#if allowedVat.length > 1}<span class="vat">{t.invoices.vat}</span>{/if}
				<span class="amount">{t.invoices.amount}</span>
			</div>

			<ol bind:this={listElement} aria-describedby={errors.lines ? `${id}-lines-error` : undefined}>
				{#each lines as line, index (line.key)}
					{const n = $derived(index + 1)}
					{const field = $derived(`${id}-${line.key}`)}
					<li class={{ dragged: dragged === line.key }} aria-label={t.invoices.line(n)}>
						{#if lines.length > 1}
							<button
								type="button"
								class="grip"
								aria-label={t.invoices.moveLine(n)}
								title={t.invoices.moveLine(n)}
								onpointerdown={(event) => drag(event, line.key)}
								onkeydown={(event) => nudge(event, line.key)}
							>
								<GripVertical size={18} aria-hidden="true" />
							</button>
						{/if}
						<div class="field description">
							<label for="{field}-description">{t.invoices.description}</label>
							<textarea
								id="{field}-description"
								name="description"
								rows="1"
								bind:value={line.description}
								oninput={(event) => fit(event.currentTarget)}
								{@attach fit}
								aria-invalid={line.errors.description ? 'true' : undefined}
								aria-describedby={line.errors.description
									? `${field}-description-error`
									: undefined}></textarea>
							{#if line.errors.description}
								<p class="error" id="{field}-description-error">{line.errors.description}</p>
							{/if}
						</div>
						<div class="field quantity">
							<label for="{field}-quantity">{t.invoices.quantity}</label>
							<input
								id="{field}-quantity"
								name="quantity"
								class="figures"
								bind:value={line.quantity}
								onfocus={enter}
								onclick={click}
								onkeydown={(event) => onwards(event, index)}
								inputmode={context.isCreditNote ? undefined : 'decimal'}
								autocomplete="off"
								aria-invalid={line.errors.quantity ? 'true' : undefined}
								aria-describedby={line.errors.quantity ? `${field}-quantity-error` : undefined}
							/>
							{#if line.errors.quantity}
								<p class="error" id="{field}-quantity-error">{line.errors.quantity}</p>
							{/if}
						</div>
						<div class="field price">
							<label for="{field}-price">{t.invoices.unitPrice}</label>
							<input
								id="{field}-price"
								name="unitPrice"
								class="figures"
								bind:value={line.unitPrice}
								onfocus={enter}
								onclick={click}
								onkeydown={(event) => onwards(event, index)}
								inputmode="decimal"
								autocomplete="off"
								placeholder="0,00"
								aria-invalid={line.errors.unitPrice ? 'true' : undefined}
								aria-describedby={line.errors.unitPrice ? `${field}-price-error` : undefined}
							/>
							<!-- What a credit note takes back is said by the quantity. -->
							{#if !context.isCreditNote}<PlusMinus />{/if}
							{#if line.errors.unitPrice}
								<p class="error" id="{field}-price-error">{line.errors.unitPrice}</p>
							{/if}
						</div>
						{#if allowedVat.length > 1}
							<div class="field vat">
								<label for="{field}-vat">{t.invoices.vat}</label>
								<select
									id="{field}-vat"
									name="vat"
									bind:value={() => shownVat(line.vat), (kind) => (line.vat = kind)}
								>
									{#each allowedVat as kind (kind)}
										<option value={kind}>{vatLabel(kind)}</option>
									{/each}
								</select>
							</div>
						{:else}
							<input type="hidden" name="vat" value={shownVat(line.vat)} />
						{/if}
						<p class="amount">
							<span class="label">{t.invoices.amount}</span>
							<span class="figures">{amountText(line) || '–'}</span>
						</p>
						<details
							class={['period', { bare: !line.periodFrom && !line.periodTo && !periodOpen(line) }]}
							bind:open={() => periodOpen(line), (open) => (line.open = open)}
						>
							<summary title={t.invoices.period}>
								<CalendarRange size={16} aria-hidden="true" />
								<span>{periodLabel(line)}</span>
							</summary>
							<div class="period-fields">
								{#key line.filled}
									<DateField
										label={t.invoices.periodFrom}
										name="periodFrom"
										value={line.periodFrom ?? ''}
										onchange={(value) => (line.periodFrom = value)}
										error={line.errors.periodFrom}
										width="short"
									/>
									<DateField
										label={t.invoices.periodTo}
										name="periodTo"
										value={line.periodTo ?? ''}
										onchange={(value) => (line.periodTo = value)}
										error={line.errors.periodTo}
										note={t.optional}
										width="short"
									/>
								{/key}
								<div class="field choice">
									<label for="{field}-period">{t.invoices.periodChoice}</label>
									<select
										id="{field}-period"
										name="periodChoice"
										onchange={(event) => {
											choosePeriod(line, event.currentTarget.value);
											event.currentTarget.value = '';
										}}
									>
										<option value="">{t.invoices.periodChoose}</option>
										{#each periodChoices as group (group.label)}
											<optgroup label={group.label}>
												{#each group.options as option (option.key)}
													<option value={option.key}>{option.label}</option>
												{/each}
											</optgroup>
										{/each}
									</select>
								</div>
								{#if scripted && index < lines.length - 1 && (line.periodFrom || line.periodTo)}
									<button
										type="button"
										class="button quiet below"
										onclick={() => copyPeriodDown(index)}
									>
										{t.invoices.periodBelow}
									</button>
								{/if}
							</div>
						</details>
						{#if lines.length > 1}
							<button
								type="button"
								class="remove"
								aria-label={t.invoices.removeLine(n)}
								title={t.invoices.removeLine(n)}
								onclick={() => removeLine(line.key)}
							>
								<Trash2 size={18} aria-hidden="true" />
							</button>
						{/if}
					</li>
				{/each}
			</ol>

			{#if lines.length < MAX_LINES}
				<div class="more">
					<button type="button" class="add" onclick={() => addLine()}>
						<Plus size={18} aria-hidden="true" />
						{t.invoices.addLine}
					</button>
				</div>
			{/if}
		</section>

		<div class="foot">
			<div class="field note">
				<label for="{id}-note">{t.invoices.note}</label>
				<p class="hint" id="{id}-note-hint">{t.invoices.noteHint}</p>
				<textarea
					id="{id}-note"
					name="note"
					rows="3"
					value={values.note}
					oninput={(event) => fit(event.currentTarget)}
					{@attach fit}
					aria-invalid={errors.note ? 'true' : undefined}
					aria-describedby="{id}-note-hint{errors.note ? ` ${id}-note-error` : ''}"></textarea>
				{#if errors.note}<p class="error" id="{id}-note-error">{errors.note}</p>{/if}
			</div>

			<dl class="totals" aria-live="polite">
				{#each totals as total, index (index)}
					<div class={{ strong: total.strong }}>
						<dt>{total.label}</dt>
						<dd class="figures">{total.value}</dd>
					</div>
				{/each}
			</dl>
		</div>
	</div>

	<TypedWork {work} />
	<div class="ends">
		<button class="button" disabled={work.busy}>{t.save}</button>
		<a class="button quiet" href={backHref} {@attach work.cancels}>{t.cancel}</a>
	</div>
</form>

<style>
	.field {
		display: grid;
		gap: 6px;
		min-width: 0;
	}
	.hint {
		margin-top: -4px;
		color: var(--muted);
		font-size: 0.9375rem;
	}
	input:not([type='hidden']),
	select,
	textarea {
		width: 100%;
		min-height: var(--tap);
		padding: 0 12px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
	}
	textarea {
		display: block;
		/* One line of text is then exactly as high as the fields beside it. */
		padding: calc((var(--tap) - 1.5em - 2px) / 2) 12px;
		resize: none;
		overflow: hidden;
	}
	select {
		appearance: none;
		padding-right: 34px;
		background-image: var(--select-arrow);
		background-repeat: no-repeat;
		background-position: right 8px center;
		background-size: 20px;
		text-overflow: ellipsis;
	}
	input:focus-visible,
	select:focus-visible,
	textarea:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: -1px;
		border-radius: var(--radius);
	}
	[aria-invalid='true'] {
		border-color: var(--serious);
		box-shadow: inset 0 0 0 1px var(--serious);
	}
	.error {
		color: var(--serious);
		font-size: 0.9375rem;
	}

	/* The sheet: three parts, divided by lines. */
	.sheet {
		--side: 20px;
		/* What stands beside a figure, such as the bin, has its place in the margin. */
		container: invoice / inline-size;
	}
	.parties,
	.foot {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 20px;
		padding: 20px var(--side);
	}
	.client {
		display: grid;
		gap: 10px;
		align-content: start;
	}
	.client .name {
		font-weight: 600;
	}
	.address {
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	.followed {
		display: flex;
		align-items: center;
		min-height: var(--tap);
		/* In line with the dates in the fields around it. */
		padding-left: 13px;
	}

	/* The facts are short: beside their names on a phone too, unless it is a narrow one. */
	@container invoice (min-width: 20rem) {
		.facts-form {
			--field-columns: 6.75rem minmax(0, 1fr);
			--label-drop: calc((var(--tap) - 1.5em) / 2);
			gap: 10px;
		}
	}

	/* The lines. On a phone each line is a block of its own: the description, then the
	   figures side by side, then the amount with the button to take the line away. */
	.intro,
	.wrong,
	.more {
		padding-inline: var(--side);
	}
	.intro {
		padding-block: 16px 0;
		border-top: 1px solid var(--rule);
	}
	.wrong {
		padding-block: 8px;
	}
	.columns {
		display: none;
	}
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 3fr) minmax(0, 4fr);
		grid-template-areas:
			'description description'
			'quantity price'
			'period period'
			'amount remove';
		gap: 12px;
		align-items: start;
		padding: 16px var(--side);
	}
	.with-vat li {
		grid-template-areas:
			'description description'
			'quantity price'
			'vat vat'
			'period period'
			'amount remove';
	}
	/* The VAT stands beside the price, unless a narrow phone has no room for both. */
	@container invoice (min-width: 21rem) {
		.with-vat li {
			grid-template-columns: minmax(0, 3fr) minmax(0, 5fr) minmax(0, 4fr);
			grid-template-areas:
				'description description description'
				'quantity price vat'
				'period period period'
				'amount amount remove';
		}
	}
	li + li {
		border-top: 1px solid var(--rule);
	}
	.description {
		grid-area: description;
	}
	.quantity {
		grid-area: quantity;
	}
	.price {
		grid-area: price;
	}
	.vat {
		grid-area: vat;
	}
	.period {
		grid-area: period;
		min-width: 0;
	}
	summary {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: var(--tap);
		color: var(--link);
		cursor: pointer;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	.period-fields {
		display: flex;
		flex-wrap: wrap;
		align-items: start;
		gap: 12px;
		padding-bottom: 6px;
	}
	.period-fields .below {
		align-self: end;
	}
	.period-fields > :global(.field) {
		width: 11rem;
		max-width: 100%;
	}
	.period-fields .choice {
		width: 15rem;
	}
	.quantity input,
	.price input {
		text-align: right;
	}
	/* The button in the field lies over it, whether or not the name stands above it. */
	.price input,
	.price :global(.plus-minus) {
		grid-row: 2;
	}
	li .amount {
		grid-area: amount;
		display: flex;
		align-items: baseline;
		gap: 10px;
		min-height: 44px;
		padding-top: 10px;
	}
	li .amount .label {
		color: var(--muted);
	}
	.remove,
	.grip {
		grid-area: remove;
		justify-self: end;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		padding: 0;
		border: 0;
		border-radius: var(--radius);
		background: none;
		color: var(--muted);
		font: inherit;
		cursor: pointer;
	}
	.remove:hover {
		color: var(--serious);
	}
	/* The grip to drag a line by. On a phone it stands beside the bin. */
	.grip {
		margin-right: 48px;
		cursor: grab;
		/* Dragging with a finger moves the line, not the page. */
		touch-action: none;
	}
	.grip:hover,
	.dragged .grip {
		color: var(--ink);
	}
	li.dragged {
		background: var(--paper);
	}
	.dragged .grip {
		cursor: grabbing;
	}
	.more {
		padding-bottom: 8px;
	}
	.add {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: var(--tap);
		margin-left: -8px;
		padding: 0 8px;
		border: 0;
		border-radius: var(--radius);
		background: none;
		color: var(--link);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}
	.add:hover {
		background: var(--paper);
	}

	.foot {
		border-top: 1px solid var(--rule);
	}
	/* The totals come first on a phone: they belong to the lines above them. */
	.totals {
		order: -1;
		margin: 0;
	}
	.totals div {
		display: flex;
		justify-content: space-between;
		gap: 16px;
		padding: 3px 0;
	}
	.totals dt {
		color: var(--muted);
	}
	.totals .strong {
		margin-top: 8px;
		padding-top: 10px;
		border-top: 1px solid var(--ink);
		font-size: 1.1875rem;
		font-weight: 650;
	}
	.totals .strong dt {
		color: var(--ink);
	}

	/* With room to spare the lines are a table to type in: every cell is a field, and only
	   the cell that has the keyboard has an edge of its own. The room is that of the sheet,
	   not of the screen: the fixed columns need 41rem, and the description has to keep a
	   useful width next to them. */
	@container invoice (min-width: 51rem) {
		.parties,
		.foot {
			gap: 48px;
			padding-block: 24px;
		}
		.sheet > * {
			--side: 36px;
		}
		.parties {
			grid-template-columns: minmax(0, 32rem) minmax(0, 27rem);
			justify-content: space-between;
		}
		.facts-form {
			--field-columns: 8rem minmax(0, 1fr);
		}
		.client {
			--field-columns: 4.5rem minmax(0, 1fr);
			--label-drop: calc((var(--tap) - 1.5em) / 2);
		}
		.client .name {
			padding-top: var(--label-drop);
		}
		/* Under the text of the field above it. */
		.address {
			padding-left: calc(4.5rem + 6px + 13px);
		}

		.lines {
			--columns: 23px minmax(0, 1fr) 5.5rem 8.5rem 8.5rem 36px;
			--areas: 'grip description quantity price amount remove';
		}
		.lines.with-vat {
			--columns: 23px minmax(0, 1fr) 5.5rem 8.5rem 8rem 8.5rem 36px;
			--areas: 'grip description quantity price vat amount remove';
		}
		.intro,
		li .field > :is(label, .label),
		li .amount .label {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
		/* The label inside a period keeps its place: those fields are not columns. */
		li .period-fields .field > label {
			position: static;
			width: auto;
			height: auto;
			clip-path: none;
		}
		.columns {
			display: grid;
			grid-template-columns: var(--columns);
			grid-template-areas: var(--areas);
			align-items: center;
			min-height: 36px;
			border-block: 1px solid var(--rule);
			background: color-mix(in srgb, var(--paper) 55%, var(--surface));
			color: var(--muted);
			font-size: 0.875rem;
			font-weight: 500;
		}
		.columns > * {
			padding-inline: 13px;
		}
		.columns .amount {
			grid-area: amount;
			padding-right: 0;
		}
		.columns small {
			font-size: inherit;
			font-weight: 400;
		}
		.columns :is(.quantity, .price, .amount) {
			text-align: right;
		}
		li,
		.with-vat li {
			grid-template-columns: var(--columns);
			grid-template-areas: var(--areas);
			gap: 0;
			align-items: stretch;
			padding: 0;
		}
		li > .field {
			align-content: start;
			border-left: 1px solid var(--rule);
		}
		li > .field > :is(input, textarea, select) {
			min-height: var(--row);
			height: 100%;
			border-color: transparent;
			border-radius: 0;
			background-color: transparent;
		}
		.price input,
		.price :global(.plus-minus) {
			grid-row: 1;
		}
		li > .field > textarea {
			height: auto;
			padding-block: calc((var(--row) - 1.5em - 2px) / 2);
			padding-right: 44px;
		}
		li > .field > :is(input, textarea, select):hover {
			background-color: color-mix(in srgb, var(--paper) 55%, transparent);
		}
		li > .field > :is(input, textarea, select):focus-visible {
			outline-offset: -2px;
			border-radius: 2px;
			background-color: var(--surface);
		}
		li > .field > [aria-invalid='true'] {
			box-shadow: inset 0 0 0 1.5px var(--serious);
		}
		li > .field > .error {
			padding: 2px 13px 8px;
			font-size: 0.875rem;
		}
		li > .description {
			border-left-color: transparent;
		}
		li .amount {
			justify-content: flex-end;
			min-height: var(--row);
			padding: calc((var(--row) - 1.5em) / 2) 0 0 13px;
			border-left: 1px solid var(--rule);
		}
		.remove {
			width: 100%;
			height: var(--row);
		}
		.grip {
			grid-area: grip;
			width: 100%;
			height: var(--row);
			margin: 0;
		}
		/* Quiet until the line is being worked on. */
		.grip,
		.remove,
		.period.bare summary {
			opacity: 0.45;
		}
		li:is(:hover, :focus-within) :is(.grip, .remove, .period.bare summary) {
			opacity: 1;
		}

		/* A period is added with the small button in the description, and then stands under it. */
		.period {
			grid-area: 2 / 2 / 3 / -1;
			padding-inline: 13px;
		}
		.period summary {
			min-height: 0;
			padding-bottom: 10px;
			font-size: 0.9375rem;
		}
		.period-fields {
			padding-bottom: 14px;
		}
		.period.bare {
			grid-area: description;
			position: absolute;
			inset: 0 0 auto auto;
			padding: 0;
		}
		.period.bare summary {
			justify-content: center;
			width: 40px;
			height: var(--row);
			padding: 0;
			color: var(--muted);
		}
		.period.bare summary:hover {
			color: var(--link);
		}
		.period.bare summary span {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}

		.more {
			padding-block: 4px;
			border-top: 1px solid var(--rule);
		}

		/* The totals end where the amounts end. */
		.foot {
			grid-template-columns: minmax(0, 1fr) 21rem;
		}
		.totals {
			order: 0;
		}
		.note {
			max-width: 32rem;
		}
	}
	/* Here "(optioneel)" fits on the line of the name it belongs to. */
	@container invoice (min-width: 62rem) {
		.facts-form {
			--field-columns: 12rem minmax(0, 1fr);
		}
	}
</style>
