<script lang="ts">
	import { Camera, Trash2 } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import type { VatScheme } from '#lib/company.ts';
	import {
		burdenOf,
		COST_CATEGORIES,
		COST_VAT_KINDS,
		costVatChoices,
		MAX_RECEIPT_BYTES,
		PAID_WITH,
		RECEIPT_TYPES,
		isOwedHere,
		vatOf,
		type CostCategory,
		type CostFormErrors,
		type CostFormValues,
		type CostVat,
		type ReceiptType
	} from '#lib/cost.ts';
	import { isIsoDate, yearOf, type IsoDate } from '#lib/dates.ts';
	import { isDepreciable, MAX_YEARS, MIN_YEARS } from '#lib/depreciation.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney, parseMoney } from '#lib/money.ts';
	import { showOutcome } from '#lib/show-outcome.ts';
	import { costScheme, type SchemeChange } from '#lib/vat-scheme.ts';
	import { shrinkPhoto } from '#lib/shrink-photo.ts';
	import { hasRules, rulesFor } from '#lib/tax/rules/index.ts';
	import DateField from './DateField.svelte';
	import Field from './Field.svelte';
	import ReceiptView from './ReceiptView.svelte';

	type Props = {
		values: CostFormValues;
		errors: CostFormErrors;
		/**
		 * Since when each VAT scheme applies. Whether the business deducts VAT on the date of
		 * the cost decides whether the VAT on it is asked.
		 */
		schemes: SchemeChange[];
		/** The date of the saved cost and the scheme it is changed under. */
		saved?: { date: IsoDate; scheme: VatScheme };
		/** Names that were used before, to pick from while typing. */
		suppliers: string[];
		today: IsoDate;
		/** The receipt that is kept with the cost now. */
		receipt?: { name: string; href: string; type: ReceiptType } | null;
		/** Where "Annuleren" leads. */
		back: string;
		/** Entered from a bank line: it was paid from the business account. */
		fromBank?: boolean;
	};
	let {
		values,
		errors,
		schemes,
		saved,
		suppliers,
		today,
		receipt = null,
		back,
		fromBank = false
	}: Props = $props();
	const t = $derived(pageTexts());
	const id = $props.id();
	let busy = $state(false);

	// What is in the fields the calculation under the amount depends on. They follow what
	// is typed, and what the server sends back after saving with a mistake.
	let date = $derived(values.date);
	const scheme = $derived(costScheme(schemes, isIsoDate(date) ? date : today, saved));
	let total = $derived(values.total);
	// Without deduction only owed VAT is a choice; a rate counts as "not reversed".
	let vat = $derived(
		scheme === 'standard' || isOwedHere(values.vat as CostVat) ? values.vat : 'none'
	);
	let category = $derived(values.category);
	let typedVat = $derived(values.vatAmount);
	let depreciate = $derived(values.depreciate === '1');
	let usefulYears = $derived(values.usefulYears);
	let residualValue = $derived(values.residualValue);

	const withVat = $derived(scheme === 'standard');
	const year = $derived(isIsoDate(date) && hasRules(yearOf(date)) ? yearOf(date) : yearOf(today));
	const rates = $derived(rulesFor(year).vatRates);
	const vatLabel = (kind: CostVat) =>
		kind === 'high'
			? t.costs.vatKinds.high(rates.high)
			: kind === 'low'
				? t.costs.vatKinds.low(rates.low)
				: kind === 'none' && !withVat
					? t.costs.notReversed
					: t.costs.vatKinds[kind];

	/** What Stuiver works out from the amount, said under it. */
	const worked = $derived.by(() => {
		const amount = parseMoney(total);
		const kind = COST_VAT_KINDS.find((one) => one === vat);
		if (!amount || !kind || kind === 'mixed' || kind === 'none') return null;
		if (!withVat && !isOwedHere(kind)) return null;
		const result = vatOf(
			{
				date: `${year}-01-01`,
				total: amount,
				vat: kind,
				typedVat: 0,
				category: (category || 'other') as CostCategory
			},
			scheme
		);
		const shown = formatMoney(result.vatAmount, t.locale);
		if (!isOwedHere(kind)) return t.costs.ofWhichVat(shown);
		return result.deductibleVat === 0
			? t.costs.vatOwedNotDeducted(shown)
			: t.costs.vatOwedHere(shown);
	});
	/** Whether the amount on the receipt holds Dutch VAT; an invoice from abroad has none. */
	const vatInAmount = $derived(withVat && (vat === 'high' || vat === 'low' || vat === 'mixed'));
	const notDeductible = $derived(
		withVat && category === 'hospitality' && (vat === 'high' || vat === 'low' || vat === 'mixed')
	);

	/** Depreciation is asked from the amount on that the business bears itself. */
	const depreciable = $derived.by(() => {
		const amount = parseMoney(total);
		const kind = COST_VAT_KINDS.find((one) => one === vat);
		if (!amount || !kind) return false;
		const result = vatOf(
			{
				date: `${year}-01-01`,
				total: amount,
				vat: kind,
				typedVat: parseMoney(typedVat) ?? 0,
				category: (category || 'other') as CostCategory
			},
			scheme
		);
		return isDepreciable(burdenOf({ total: amount, ...result }), year);
	});
	const threshold = $derived(
		formatMoney(rulesFor(year).depreciation.threshold, t.locale).replace(/,00$/, '')
	);

	// The receipt: the file that was picked, made smaller when it is a large photo.
	let picked = $state<{ name: string; type: ReceiptType; url: string } | null>(null);
	let smaller: File | null = null;
	let removed = $state(false);
	let fileError = $state('');
	let input = $state<HTMLInputElement>();

	async function choose() {
		const file = input?.files?.[0];
		forget();
		if (!file) return;
		const kept = await shrinkPhoto(file);
		if (kept.size > MAX_RECEIPT_BYTES) {
			if (input) input.value = '';
			fileError = t.costs.invalid.receiptTooLarge(MAX_RECEIPT_BYTES / 1024 / 1024);
			return;
		}
		smaller = kept === file ? null : kept;
		// Only a kind that can be kept is shown; the server reads the file itself.
		const type = RECEIPT_TYPES.find((one) => one === kept.type);
		if (type) picked = { name: file.name, type, url: URL.createObjectURL(kept) };
		removed = false;
	}

	function forget() {
		if (picked) URL.revokeObjectURL(picked.url);
		picked = null;
		smaller = null;
		fileError = '';
	}

	function takeAway() {
		forget();
		if (input) input.value = '';
		if (receipt) removed = true;
	}

	const kept = $derived(receipt && !removed && !picked ? receipt : null);
	const receiptError = $derived(fileError || errors.receipt);
	/** The receipt to show next to the form: the one just picked, or the one that is kept. */
	const shown = $derived(
		picked ? { src: picked.url, type: picked.type } : kept && { src: kept.href, type: kept.type }
	);
</script>

<!-- On a wide screen the receipt stands next to the form, to type it over from. -->
<div class="entry">
	<form
		class="form"
		method="POST"
		enctype="multipart/form-data"
		novalidate
		{@attach enhance(({ formData }) => {
			busy = true;
			if (smaller) formData.set('receipt', smaller, smaller.name);
			return async ({ result, update }) => {
				await update({ reset: false });
				if (result.type === 'failure') await showOutcome();
				busy = false;
			};
		})}
	>
		<div class="group">
			<DateField
				label={t.costs.date}
				name="date"
				value={values.date}
				error={errors.date}
				width="short"
				max={today}
				required
				onchange={(value) => (date = value)}
			/>
			<Field
				label={t.costs.supplier}
				name="supplier"
				value={values.supplier}
				error={errors.supplier}
				list="{id}-suppliers"
				autocomplete="off"
				required
			/>
			<datalist id="{id}-suppliers">
				{#each suppliers as supplier (supplier)}
					<option value={supplier}></option>
				{/each}
			</datalist>

			<div class="amounts">
				<Field
					label={vatInAmount ? t.costs.amountWithVat : t.costs.amount}
					name="total"
					value={values.total}
					error={errors.total}
					oninput={(event) => (total = event.currentTarget.value)}
					inputmode="decimal"
					autocomplete="off"
					width="short"
					required
				/>
				<div class="field">
					<label for="{id}-vat">{t.costs.vat}</label>
					<select
						id="{id}-vat"
						name="vat"
						bind:value={vat}
						aria-invalid={errors.vat ? 'true' : undefined}
					>
						{#each costVatChoices(scheme) as kind (kind)}
							<option value={kind}>{vatLabel(kind)}</option>
						{/each}
					</select>
					{#if errors.vat}<p class="error">{errors.vat}</p>{/if}
				</div>
			</div>
			{#if withVat && vat === 'mixed'}
				<Field
					label={t.costs.vatAmount}
					name="vatAmount"
					value={values.vatAmount}
					error={errors.vatAmount}
					oninput={(event) => (typedVat = event.currentTarget.value)}
					inputmode="decimal"
					autocomplete="off"
					width="short"
					required
				/>
			{/if}
			{#if worked}<p class="worked muted" aria-live="polite">{worked}</p>{/if}
			{#if (parseMoney(total) ?? 0) < 0}
				<p class="muted">{t.costs.returnedRefund}</p>
			{/if}

			<div class="field">
				<label for="{id}-category">{t.costs.category}</label>
				<select
					id="{id}-category"
					name="category"
					bind:value={category}
					aria-invalid={errors.category ? 'true' : undefined}
					aria-describedby={errors.category ? `${id}-category-error` : undefined}
				>
					<option value="" disabled>{t.costs.chooseCategory}</option>
					{#each COST_CATEGORIES as one (one)}
						<option value={one}>{t.costs.categories[one]}</option>
					{/each}
				</select>
				{#if errors.category}
					<p class="error" id="{id}-category-error">{errors.category}</p>
				{/if}
				{#if notDeductible}<p class="muted">{t.costs.vatNotDeductible}</p>{/if}
			</div>

			{#if depreciable}
				<div class="field">
					<label class="check">
						<input type="checkbox" name="depreciate" value="1" bind:checked={depreciate} />
						{t.costs.longUse}
					</label>
					<p class="muted">{t.costs.longUseNote(threshold, withVat)}</p>
				</div>
				{#if depreciate}
					<Field
						label={t.costs.usefulYears}
						name="usefulYears"
						value={usefulYears}
						error={errors.usefulYears}
						oninput={(event) => (usefulYears = event.currentTarget.value)}
						inputmode="numeric"
						autocomplete="off"
						width="short"
						min={MIN_YEARS}
						max={MAX_YEARS}
						required
					/>
					<Field
						label={t.costs.residualValue}
						name="residualValue"
						value={residualValue}
						error={errors.residualValue}
						oninput={(event) => (residualValue = event.currentTarget.value)}
						note={t.optional}
						inputmode="decimal"
						autocomplete="off"
						width="short"
					/>
					<p class="worked muted">{t.costs.residualValueNote}</p>
				{/if}
			{/if}

			{#if !fromBank}
				<div class="field">
					<label for="{id}-paid-with">{t.costs.paidWith}</label>
					<select
						id="{id}-paid-with"
						name="paidWith"
						value={values.paidWith}
						aria-invalid={errors.paidWith ? 'true' : undefined}
					>
						{#each PAID_WITH as one (one)}
							<option value={one}>{t.costs.paidWithChoices[one]}</option>
						{/each}
					</select>
					{#if errors.paidWith}<p class="error">{errors.paidWith}</p>{/if}
				</div>
			{/if}

			<Field
				label={t.costs.description}
				name="description"
				value={values.description}
				error={errors.description}
				note={t.optional}
				autocomplete="off"
			/>
		</div>

		<div class="group">
			<div class="field">
				<span class="label">{t.costs.receipt} <span class="note">{t.optional}</span></span>
				{#if picked}
					{#if picked.type !== 'application/pdf'}
						<img class="thumb" src={picked.url} alt="" />
					{/if}
					<p class="file">{picked.name}</p>
				{:else if kept}
					<p class="file">
						<a href={kept.href} target="_blank" rel="noopener">{kept.name}</a>
					</p>
				{/if}
				<div class="pick">
					<label class="button quiet">
						<Camera size={20} aria-hidden="true" />
						{picked || kept ? t.costs.otherReceipt : t.costs.chooseReceipt}
						<input
							bind:this={input}
							class="sr"
							type="file"
							name="receipt"
							accept={RECEIPT_TYPES.join(',')}
							aria-invalid={receiptError ? 'true' : undefined}
							aria-describedby={receiptError ? `${id}-receipt-error` : undefined}
							onchange={choose}
						/>
					</label>
					{#if picked || kept}
						<button type="button" class="button quiet" onclick={takeAway}>
							<Trash2 size={20} aria-hidden="true" />
							{t.costs.removeReceipt}
						</button>
					{/if}
				</div>
				{#if removed}<input type="hidden" name="removeReceipt" value="1" />{/if}
				{#if receiptError}
					<p class="error" id="{id}-receipt-error">{receiptError}</p>
				{/if}
			</div>
		</div>

		<div class="end">
			<button class="button" disabled={busy}>{t.save}</button>
			<a class="button quiet" href={back}>{t.cancel}</a>
		</div>
	</form>

	<aside>
		{#if shown}
			{#key shown.src}
				<ReceiptView src={shown.src} type={shown.type} label={t.costs.receipt} />
			{/key}
		{:else}
			<p class="empty muted">{t.costs.noReceipt}</p>
		{/if}
	</aside>
</div>

<style>
	.entry {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 32px;
		align-items: start;
	}
	aside {
		display: none;
	}
	@container page (min-width: 62rem) {
		.entry {
			grid-template-columns: minmax(20rem, 30rem) minmax(0, 1fr);
		}
		aside {
			display: grid;
			position: sticky;
			top: calc(53px + 20px);
		}
		/* The receipt is shown large next to the form, so not small inside it as well. */
		.field .thumb {
			display: none;
		}
	}
	.empty {
		display: grid;
		place-items: center;
		min-height: 20rem;
		border: 1px dashed var(--field-edge);
		border-radius: var(--radius-card);
	}
	.field {
		display: grid;
		gap: 6px;
		justify-items: start;
	}
	label,
	.label {
		font-weight: 600;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: var(--tap);
		cursor: pointer;
	}
	.check input {
		flex: none;
		width: 20px;
		height: 20px;
		margin: 0;
		accent-color: var(--action);
	}
	.note {
		color: var(--muted);
		font-weight: 400;
	}
	/* The amount and its VAT belong together and stand side by side. */
	.amounts {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 16px;
		align-items: start;
	}
	.amounts > :global(.field) {
		flex: 0 1 11rem;
	}
	.amounts > .field:last-child {
		flex: 1 1 12rem;
		max-width: 20rem;
		justify-items: stretch;
	}
	.worked {
		margin-top: -8px;
	}
	select {
		appearance: none;
		width: 100%;
		max-width: 24rem;
		min-height: var(--tap);
		padding: 0 38px 0 14px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background-color: var(--surface);
		background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2356646a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m7 10 5 5 5-5'/%3E%3C/svg%3E");
		background-repeat: no-repeat;
		background-position: right 10px center;
		background-size: 22px;
		color: var(--ink);
		font: inherit;
	}
	@media (prefers-color-scheme: dark) {
		select {
			background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23a3aeb0' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m7 10 5 5 5-5'/%3E%3C/svg%3E");
		}
	}
	select:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: 1px;
	}
	select[aria-invalid='true'] {
		border-color: var(--serious);
		box-shadow: inset 0 0 0 1px var(--serious);
	}
	.error {
		color: var(--serious);
		font-size: 0.9375rem;
	}
	.pick,
	.end {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}
	.pick label {
		cursor: pointer;
	}
	/* The field for the file is not shown; its button shows where the keyboard is. */
	.pick label:focus-within {
		outline: 2px solid var(--link);
		outline-offset: 2px;
	}
	.thumb {
		max-width: min(100%, 12rem);
		max-height: 12rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius);
	}
	.file {
		overflow-wrap: anywhere;
	}
</style>
