<script lang="ts">
	import DateField from '#lib/components/DateField.svelte';
	import ClientPicker from '#lib/components/ClientPicker.svelte';
	import { CalendarRange, GripVertical, Plus, Trash2 } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import { formatDateInput, isIsoDate, todayInTheNetherlands, yearOf } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { periodText, totalLines } from '#lib/invoice-document.ts';
	import {
		amountOf,
		deliveryDateOf,
		emptyLine,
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
	import { showOutcome } from '#lib/show-outcome.ts';
	import { isSaleVat, vatRateOf } from '#lib/tax/vat.ts';
	import { parsePeriod, periodDates, periodKey, periodOf, type Period } from '#lib/vat-period.ts';
	import { schemeOn } from '#lib/vat-scheme.ts';
	import Field from './Field.svelte';
	import Notice from './Notice.svelte';

	type Props = {
		values: InvoiceFormValues;
		errors: InvoiceFormErrors;
		context: InvoiceFormContext;
		/** Where "back" leads: the screen this form was opened from. */
		backHref: string;
	};
	let { values, errors, context, backHref }: Props = $props();
	const t = $derived(pageTexts());
	const id = $props.id();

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
	let nextKey = lines.length;
	let busy = $state(false);
	/** For what only works with JavaScript. */
	let scripted = $state(false);
	$effect(() => {
		scripted = true;
	});
	/** The form was sent but no answer came back. */
	let notSent = $state(false);
	let listElement: HTMLOListElement | undefined = $state();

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

<form
	class="form wide"
	method="POST"
	novalidate
	{@attach enhance(() => {
		busy = true;
		notSent = false;
		return async ({ result, update }) => {
			// No answer, or one that makes no sense, as on a train: everything that was typed
			// stays where it is, to try again.
			if (result.type === 'error') notSent = true;
			else {
				await update({ reset: false });
				if (result.type === 'failure') await showOutcome();
			}
			busy = false;
		};
	})}
>
	{#if context.revision !== null}
		<input type="hidden" name="revision" value={context.revision} />
	{/if}
	<div class="group head">
		{#if context.isCreditNote}
			{const client = $derived(context.clients.find(({ id }) => String(id) === values.clientId))}
			<input type="hidden" name="clientId" value={values.clientId} />
			<div class="field">
				<span class="label">{t.invoices.client}</span>
				<p>{client?.name}</p>
			</div>
		{:else}
			<ClientPicker clients={context.clients} value={values.clientId} error={errors.clientId} />
		{/if}

		<div class="dates">
			<DateField
				label={t.invoices.invoiceDate}
				name="invoiceDate"
				value={invoiceDate}
				onchange={(value) => (invoiceDate = value)}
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
					error={errors.deliveryDate}
					note={t.optional}
				/>
			{/if}
		</div>
		<Field
			label={t.invoices.reference}
			name="reference"
			value={values.reference}
			error={errors.reference}
			note={t.optional}
			autocomplete="off"
		/>
	</div>

	<section class="group lines" aria-labelledby="{id}-lines">
		<div>
			<h2 id="{id}-lines">{t.invoices.lines}</h2>
			{#if allowedVat.length > 1}<p class="muted">{t.invoices.pricesExVat}</p>{/if}
		</div>
		{#if errors.lines}<p class="error" id="{id}-lines-error">{errors.lines}</p>{/if}

		<ol bind:this={listElement} aria-describedby={errors.lines ? `${id}-lines-error` : undefined}>
			{#each lines as line, index (line.key)}
				{const n = $derived(index + 1)}
				{const field = $derived(`${id}-${line.key}`)}
				<li
					class={{ 'with-vat': allowedVat.length > 1, dragged: dragged === line.key }}
					aria-label={t.invoices.line(n)}
				>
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
							aria-describedby={line.errors.description ? `${field}-description-error` : undefined}
						></textarea>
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
							inputmode="decimal"
							autocomplete="off"
							placeholder="0,00"
							aria-invalid={line.errors.unitPrice ? 'true' : undefined}
							aria-describedby={line.errors.unitPrice ? `${field}-price-error` : undefined}
						/>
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
						class="period"
						bind:open={
							() => line.open ?? Boolean(line.errors.periodFrom || line.errors.periodTo),
							(open) => (line.open = open)
						}
					>
						<summary>
							<CalendarRange size={16} aria-hidden="true" />
							{periodLabel(line)}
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
							<Trash2 size={20} aria-hidden="true" />
						</button>
					{/if}
				</li>
			{/each}
		</ol>

		{#if lines.length < MAX_LINES}
			<button type="button" class="button quiet add" onclick={() => addLine()}>
				<Plus size={20} aria-hidden="true" />
				{t.invoices.addLine}
			</button>
		{/if}

		<dl class="totals" aria-live="polite">
			{#each totals as total, index (index)}
				<div class={{ strong: total.strong }}>
					<dt>{total.label}</dt>
					<dd class="figures">{total.value}</dd>
				</div>
			{/each}
		</dl>
	</section>

	<div class="group">
		<div class="field">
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
	</div>

	{#if notSent}
		<Notice kind="serious"><p>{t.invoices.notSent}</p></Notice>
	{/if}
	<div class="actions">
		<button class="button" disabled={busy}>{t.save}</button>
		<a class="button quiet" href={backHref}>{t.cancel}</a>
	</div>
</form>

<style>
	.field {
		display: grid;
		gap: 6px;
		min-width: 0;
	}
	label,
	.label {
		font-weight: 600;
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
		padding: 0 14px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
	}
	textarea {
		display: block;
		/* One line of text is then exactly as high as the fields beside it. */
		padding: calc((var(--tap) - 1.5em - 2px) / 2) 14px;
		resize: none;
		overflow: hidden;
	}
	select {
		appearance: none;
		padding-right: 38px;
		background-image: var(--select-arrow);
		background-repeat: no-repeat;
		background-position: right 10px center;
		background-size: 22px;
		text-overflow: ellipsis;
	}
	input:focus-visible,
	select:focus-visible,
	textarea:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: 1px;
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

	/* Under each other on a phone: a date field does not shrink to half its width. */
	.dates {
		display: grid;
		gap: 18px 12px;
		align-items: start;
	}
	@media (min-width: 480px) {
		.dates {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	/* The lines. On a phone each line is a block of its own: the description, then the
	   figures side by side, then the amount with the button to take the line away. */
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0;
	}
	li {
		display: grid;
		grid-template-columns: minmax(0, 3fr) minmax(0, 4fr);
		grid-template-areas:
			'description description'
			'quantity price'
			'period period'
			'amount remove';
		gap: 12px;
		align-items: start;
		padding: 16px 0;
		border-top: 1px solid var(--rule);
	}
	li.with-vat {
		grid-template-columns: minmax(0, 3fr) minmax(0, 4fr) minmax(0, 4fr);
		grid-template-areas:
			'description description description'
			'quantity price vat'
			'period period period'
			'amount amount remove';
	}
	li:first-child {
		padding-top: 0;
		border-top: 0;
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
	.followed {
		display: flex;
		align-items: center;
		min-height: var(--tap);
	}
	.quantity input,
	.price input {
		text-align: right;
	}
	.amount {
		grid-area: amount;
		display: flex;
		align-items: baseline;
		gap: 10px;
		min-height: 44px;
		padding-top: 10px;
	}
	.amount .label {
		color: var(--muted);
		font-weight: 400;
	}
	.remove {
		grid-area: remove;
		justify-self: end;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border: 0;
		border-radius: var(--radius);
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.remove:hover {
		background: var(--paper);
		color: var(--serious);
	}
	/* The grip to drag a line by. On a phone it stands beside the bin. */
	.grip {
		grid-area: remove;
		justify-self: end;
		margin-right: 48px;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border: 0;
		border-radius: var(--radius);
		background: none;
		color: var(--field-edge);
		cursor: grab;
		/* Dragging with a finger moves the line, not the page. */
		touch-action: none;
	}
	.grip:hover,
	.dragged .grip {
		color: var(--ink);
	}
	/* The line that is being dragged: its fields light up, not the names above them. */
	.dragged :is(input, textarea, select) {
		border-color: var(--action);
		background-color: var(--paper);
	}
	.dragged .grip {
		cursor: grabbing;
	}
	.add {
		justify-self: start;
	}

	.totals {
		margin: 0;
		padding-top: 14px;
		border-top: 1px solid var(--rule);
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
		margin-top: 6px;
		font-size: 1.1875rem;
		font-weight: 650;
	}
	.totals .strong dt {
		color: var(--ink);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		width: 100%;
	}

	/* The form may use more of a wide screen than other pages, for the lines. All its
	   blocks take that width, so their edges stay in line; the fields at the top then sit
	   next to each other instead of being stretched. */
	form {
		container: invoice / inline-size;
	}
	.lines {
		container: lines / inline-size;
	}
	@container invoice (min-width: 51rem) {
		.head {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 18px 24px;
			align-items: start;
		}
	}

	/* With room to spare a line is one row, and only the first one shows what is what.
	   The room is that of the lines themselves, not of the screen: the fixed columns need
	   37rem, and the description has to keep a useful width next to them. */
	@container lines (min-width: 48rem) {
		li,
		li.with-vat {
			grid-template-columns: minmax(0, 1fr) 5.5rem 8rem 7.5rem 44px;
			grid-template-areas:
				'description quantity price amount remove'
				'period period period period period';
			row-gap: 2px;
			padding: 6px 0;
			border-top: 0;
		}
		li.with-vat {
			grid-template-columns: minmax(0, 1fr) 5.5rem 8rem 9.5rem 7.5rem 44px;
			grid-template-areas:
				'description quantity price vat amount remove'
				'period period period period period period';
		}
		/* The grip stands in the margin before the line, so a form with one line and a form
		   with more are laid out the same. */
		li {
			position: relative;
		}
		.grip {
			grid-area: auto;
			position: absolute;
			/* Beside the fields: under the padding of the line, and on the first line also
			   under the names of the columns (one line of text and the gap below it). */
			top: 6px;
			/* Clear of the ring around a field that has the focus. */
			left: -22px;
			font: inherit;
			width: 18px;
			height: var(--tap);
			margin-right: 0;
		}
		li:first-child .grip {
			top: calc(6px + 1.5em + 6px);
		}
		li:not(:first-child) label,
		li:not(:first-child) .amount .label {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
		.amount {
			display: grid;
			gap: 6px;
			justify-items: end;
			min-height: 0;
			padding-top: 0;
		}
		.amount .label {
			font-weight: 600;
			color: var(--ink);
		}
		.amount .figures {
			display: flex;
			align-items: center;
			min-height: var(--tap);
		}
		/* Beside the fields, not below the period under them. On the first line also under
		   the names of the columns. */
		.remove {
			height: var(--tap);
		}
		li:first-child .remove {
			margin-top: calc(1.5em + 6px);
		}
		.totals {
			width: 20rem;
			max-width: 100%;
			margin-left: auto;
		}
	}
</style>
