<script lang="ts">
	import { Camera, Trash2 } from '@lucide/svelte';
	import { untrack, type Snippet } from 'svelte';
	import type { VatScheme } from '#lib/company.ts';
	import {
		burdenOf,
		COST_CATEGORIES,
		COST_VAT_KINDS,
		costVatChoices,
		MAX_RECEIPT_BYTES,
		PAID_WITH,
		RECEIPT_TYPES,
		hasDouble,
		hasSameNumber,
		isOwedHere,
		needsFullInvoice,
		supplierMeant,
		vatOf,
		type CostCategory,
		type CostFormErrors,
		type CostFormValues,
		type CostVat,
		type KnownCost,
		type KnownSupplier,
		type ReceiptType
	} from '#lib/cost.ts';
	import { isIsoDate, yearOf, type IsoDate } from '#lib/dates.ts';
	import { isDepreciable, MAX_YEARS, MIN_YEARS } from '#lib/depreciation.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney, parseMoney } from '#lib/money.ts';
	import { costScheme, schemeOn, type SchemeChange } from '#lib/vat-scheme.ts';
	import { nameKey } from '#lib/plain-text.ts';
	import { shrinkPhoto } from '#lib/shrink-photo.ts';
	import { hasRules, RULE_YEARS, rulesFor } from '#lib/tax/rules/index.ts';
	import { typedWork } from '#lib/typed-work.svelte.ts';
	import DateField from './DateField.svelte';
	import Field from './Field.svelte';
	import ReceiptDrop from './ReceiptDrop.svelte';
	import ReceiptView from './ReceiptView.svelte';
	import SuggestField from './SuggestField.svelte';
	import TypedWork from './TypedWork.svelte';

	type Props = {
		/** What is being entered or changed, as the title of the screen. */
		title: string;
		/** What went wrong or needs to be known, between the title and the sheet. */
		children?: Snippet;
		values: CostFormValues;
		errors: CostFormErrors;
		/**
		 * Since when each VAT scheme applies. Whether the business deducts VAT on the date of
		 * the cost decides whether the VAT on it is asked.
		 */
		schemes: SchemeChange[];
		/** The date of the saved cost and the scheme it is changed under. */
		saved?: { date: IsoDate; scheme: VatScheme };
		/** The contacts, to pick the supplier from while typing. */
		suppliers: KnownSupplier[];
		today: IsoDate;
		/** The receipt that is kept with the cost now. */
		receipt?: { name: string; href: string; type: ReceiptType } | null;
		/** The supplier as the form was opened, when it belongs to something that is saved. */
		supplierWas?: string;
		/** Where "Annuleren" leads. */
		back: string;
		/** Entered from a bank line: it was paid from the business account. */
		fromBank?: boolean;
		/** A movement on the bank says that it was paid. */
		paidByBank?: boolean;
		/** The costs that are entered, to warn about one that is entered twice. */
		known?: KnownCost[];
		/** The cost that is changed. */
		costId?: number;
		/** Offers to keep it unfinished. */
		draftable?: boolean;
		/** It is a draft, that can be thrown away. */
		discardable?: boolean;
	};
	let {
		title,
		children,
		values,
		errors,
		schemes,
		saved,
		suppliers,
		today,
		receipt = null,
		supplierWas,
		back,
		fromBank = false,
		paidByBank = false,
		known = [],
		costId,
		draftable = false,
		discardable = false
	}: Props = $props();
	const t = $derived(pageTexts());
	const id = $props.id();
	const work = typedWork({ prepare: finishReceipt });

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
	let kind = $derived(values.kind);
	let paid = $derived(values.paid === '1');
	let supplier = $derived(values.supplier);
	let invoiceNumber = $derived(values.invoiceNumber);
	const isInvoice = $derived(kind === 'invoice');
	const sameNumber = $derived(isInvoice && hasSameNumber(supplier, invoiceNumber, known, costId));
	const double = $derived.by(() => {
		const amount = parseMoney(total);
		return amount !== null && hasDouble({ id: costId, supplier, date, total: amount }, known);
	});

	// The supplier: what is typed, and whether it was taken from the list.
	const options = $derived(suppliers.map(({ name }) => ({ key: name, name })));
	const knownAs = (name: string) => suppliers.find((one) => nameKey(one.name) === nameKey(name));
	let chosenSupplier = $state(untrack(() => knownAs(values.supplier)?.name ?? ''));
	/** While the name is typed the list says which ones are known; after that this does. */
	let typingSupplier = $state(false);
	let typed: ReturnType<typeof setTimeout> | undefined;
	const meant = $derived(typingSupplier ? undefined : supplierMeant(supplier, suppliers));

	function pickSupplier(name: string) {
		supplier = chosenSupplier = name;
		typingSupplier = false;
		prefill(name);
	}

	function leaveSupplier() {
		prefill(supplier);
		// The question takes a line of its own. Were it there at once, the button that was pressed
		// to leave the field would move away from under the finger and do nothing.
		clearTimeout(typed);
		typed = setTimeout(() => (typingSupplier = false), 300);
	}

	// A known supplier fills in what their last cost had, in fields that were not filled in.
	// The VAT of an empty form stands at the high rate already, which nobody chose, or is
	// still to be chosen.
	const firstVat = untrack(() => values.vat);
	const untouched = untrack(() => values.category === '' && ['', 'high'].includes(values.vat));
	let categoryByHand = false;
	let vatByHand = false;
	let filledCategory = '';
	let knownVat: CostVat | null = null;

	function prefill(name: string) {
		const known = knownAs(name);
		if (!categoryByHand && (category === '' || category === filledCategory)) {
			category = filledCategory = known?.category ?? '';
		}
		// Without deduction "no VAT" was not read from a receipt, so it says nothing.
		const useful =
			known?.vat &&
			known.date &&
			costVatChoices(scheme).includes(known.vat) &&
			!(known.vat === 'none' && schemeOn(schemes, known.date) !== 'standard');
		knownVat = useful ? known!.vat! : null;
		fillVat();
	}

	/** The VAT as long as nobody chose it. Insurers charge none. */
	function fillVat() {
		if (vatByHand || !untouched) return;
		vat = category === 'insurance' ? 'none' : (knownVat ?? (withVat ? firstVat : 'none'));
	}

	const withVat = $derived(scheme === 'standard');
	/** The year whose figures are used: of the date, or else of today, or the last one known. */
	const year = $derived(
		[date, today].filter(isIsoDate).map(yearOf).find(hasRules) ?? RULE_YEARS.at(-1)!
	);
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
	const vatInAmount = $derived(withVat && ['', 'high', 'low', 'mixed'].includes(vat));
	const notDeductible = $derived(
		withVat && category === 'hospitality' && (vat === 'high' || vat === 'low' || vat === 'mixed')
	);

	/** The 21% on a policy looks like VAT, and is not. */
	const taxOnInsurance = $derived(category === 'insurance' && vatInAmount && vat !== '');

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

	/** Whether VAT would be deducted on an amount that a receipt is too little for. */
	const deductsLarge = $derived(
		withVat &&
			category !== 'hospitality' &&
			(vat === 'high' || vat === 'low' || vat === 'mixed') &&
			needsFullInvoice(parseMoney(total) ?? 0, 1, year)
	);
	const limit = $derived(
		formatMoney(rulesFor(year).simplifiedInvoiceLimit, t.locale).replace(/,00$/, '')
	);

	// The receipt: the file that was picked, made smaller when it is a large photo.
	let picked = $state<{ name: string; type: ReceiptType; url: string } | null>(null);
	let smaller: File | null = null;
	let removed = $state(false);
	let fileError = $state('');
	let input = $state<HTMLInputElement>();

	/** A photo that is being made smaller. */
	let shrinking: Promise<void> | undefined;
	const choose = () => (shrinking = receive());

	async function receive() {
		const file = input?.files?.[0];
		forget();
		if (!file) return;
		const kept = await shrinkPhoto(file);
		// Another one was picked in the meantime, or it was taken away.
		if (input?.files?.[0] !== file) return;
		// A dropped file has not been narrowed down by the file picker.
		if (!RECEIPT_TYPES.some((one) => one === kept.type) && kept.type !== '') {
			if (input) input.value = '';
			fileError = t.costs.invalid.receiptWrongType;
			return;
		}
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

	/**
	 * Before the form is sent: the photo goes along as it was made smaller, also when saving was
	 * faster than that. One that turns out to be no good holds the form back.
	 */
	async function finishReceipt(form: FormData) {
		const sent = form.get('receipt');
		await shrinking;
		if (smaller) form.set('receipt', smaller, smaller.name);
		return !(fileError && sent instanceof File && sent.size > 0);
	}

	function forget() {
		if (picked) URL.revokeObjectURL(picked.url);
		picked = null;
		smaller = null;
		fileError = '';
	}

	let over = $state(false);

	/** A file that is dragged onto one of the places for the receipt. */
	function dropped(event: DragEvent) {
		event.preventDefault();
		over = false;
		const file = event.dataTransfer?.files[0];
		if (file) take(file);
	}

	function take(file: File) {
		if (!input) return;
		// The same as picking it: the field holds it and the form sends it.
		const files = new DataTransfer();
		files.items.add(file);
		input.files = files.files;
		choose();
	}

	function dragged(event: DragEvent) {
		if (!event.dataTransfer?.types.includes('Files')) return;
		event.preventDefault();
		over = true;
	}

	/** Leaving for something inside the place is not leaving it. */
	function left(event: DragEvent) {
		const to = event.relatedTarget;
		if (!(to instanceof Node) || !(event.currentTarget as Node).contains(to)) over = false;
	}

	function takeAway() {
		forget();
		if (input) input.value = '';
		if (receipt) removed = true;
	}

	const kept = $derived(receipt && !removed && !picked ? receipt : null);
	const receiptError = $derived(fileError || errors.receipt);
	// Without JavaScript the large empty place beside the form does nothing, so the field
	// below stays until the page is live.
	let live = $state(false);
	$effect(() => {
		live = true;
	});
	/** The receipt to show next to the form: the one just picked, or the one that is kept. */
	const shown = $derived(
		picked ? { src: picked.url, type: picked.type } : kept && { src: kept.href, type: kept.type }
	);
</script>

<form class="work" method="POST" enctype="multipart/form-data" novalidate {@attach work.form}>
	{#if supplierWas !== undefined}
		<input type="hidden" name="supplierWas" value={supplierWas} />
	{/if}
	<h1>{title}</h1>
	{@render children?.()}

	<!-- The receipt beside what is typed over from it; on a phone it comes first. -->
	<div class="sheet" inert={work.busy}>
		<section
			class={['tray', { over, empty: !shown && !receiptError }]}
			aria-label={t.costs.receipt}
			ondragover={dragged}
			ondragleave={left}
			ondrop={dropped}
		>
			<div class={['pick', { spare: live && !shown && !receiptError }]}>
				{#if picked}
					<p class="file">{picked.name}</p>
				{:else if kept}
					<p class="file">
						<a href={kept.href} target="_blank" rel="noopener">{kept.name}</a>
					</p>
				{/if}
				<label class="button quiet">
					<Camera size={18} aria-hidden="true" />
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
					<button
						type="button"
						class="away"
						aria-label={t.costs.removeReceipt}
						title={t.costs.removeReceipt}
						onclick={takeAway}
					>
						<Trash2 size={18} aria-hidden="true" />
					</button>
				{/if}
			</div>
			{#if removed}<input type="hidden" name="removeReceipt" value="1" />{/if}
			{#if receiptError}
				<p class="error" id="{id}-receipt-error">{receiptError}</p>
			{/if}
			{#if shown}
				<div class="view">
					{#key shown.src}
						<ReceiptView src={shown.src} type={shown.type} label={t.costs.receipt} />
					{/key}
				</div>
			{:else}
				<div class="place">
					<ReceiptDrop pick={() => input?.click()} drop={take} />
				</div>
			{/if}
		</section>

		<div class="facts-form">
			<fieldset class="kinds">
				<legend class="sr">{t.costs.kind}</legend>
				{#each ['receipt', 'invoice'] as const as one (one)}
					<label>
						<input type="radio" name="kind" value={one} bind:group={kind} />
						<span>{t.costs.kinds[one]}</span>
					</label>
				{/each}
			</fieldset>

			<SuggestField
				label={t.costs.supplier}
				name="supplier"
				{options}
				text={supplier}
				selected={chosenSupplier}
				free
				error={errors.supplier}
				required
				oninput={(text) => {
					supplier = text;
					chosenSupplier = '';
					typingSupplier = true;
					clearTimeout(typed);
				}}
				onchoose={(option) => pickSupplier(option.name)}
				onleave={leaveSupplier}
			/>
			{#if meant}
				<button type="button" class="meant" onclick={() => pickSupplier(meant)}>
					{t.costs.supplierMeant(meant)}
				</button>
			{/if}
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

			{#if isInvoice}
				<Field
					label={t.costs.invoiceNumber}
					name="invoiceNumber"
					value={values.invoiceNumber}
					error={errors.invoiceNumber}
					oninput={(event) => (invoiceNumber = event.currentTarget.value)}
					autocomplete="off"
					width="short"
				/>
				{#if sameNumber}
					<p class="warning" role="status">{t.costs.sameNumber}</p>
				{:else if invoiceNumber.trim() === ''}
					<p class="worked muted">{t.costs.numberMissing}</p>
				{/if}
				<DateField
					label={t.costs.dueDate}
					name="dueDate"
					value={values.dueDate}
					error={errors.dueDate}
					note={t.costs.dueDateNote}
					width="short"
				/>
			{/if}

			<Field
				label={vatInAmount ? t.costs.amountWithVat : t.costs.amount}
				name="total"
				value={values.total}
				error={errors.total}
				oninput={(event) => (total = event.currentTarget.value)}
				inputmode="decimal"
				signed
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
					onchange={() => (vatByHand = true)}
					aria-invalid={errors.vat ? 'true' : undefined}
				>
					{#if withVat && values.vat === ''}
						<option value="" disabled>{t.costs.chooseVat}</option>
					{/if}
					{#each costVatChoices(scheme) as kind (kind)}
						<option value={kind}>{vatLabel(kind)}</option>
					{/each}
				</select>
				{#if errors.vat}<p class="error">{errors.vat}</p>{/if}
			</div>
			{#if withVat && vat === 'mixed'}
				<Field
					label={t.costs.vatAmount}
					name="vatAmount"
					value={values.vatAmount}
					error={errors.vatAmount}
					oninput={(event) => (typedVat = event.currentTarget.value)}
					inputmode="decimal"
					signed
					autocomplete="off"
					width="short"
					required
				/>
			{/if}
			{#if worked}<p class="worked muted" aria-live="polite">{worked}</p>{/if}
			{#if double}<p class="warning" role="status">{t.costs.possibleDouble}</p>{/if}
			{#if deductsLarge}
				{#if isInvoice}
					<p class="worked muted">{t.costs.invoiceHint}</p>
				{:else}
					<p class="warning" role="status">{t.costs.receiptNotEnough(limit)}</p>
				{/if}
			{/if}
			{#if (parseMoney(total) ?? 0) < 0}
				<p class="muted">{t.costs.returnedRefund}</p>
			{/if}

			<div class="field">
				<label for="{id}-category">{t.costs.category}</label>
				<select
					id="{id}-category"
					name="category"
					bind:value={category}
					onchange={() => {
						categoryByHand = true;
						fillVat();
					}}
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
				{#if taxOnInsurance}<p class="muted">{t.costs.insuranceTax}</p>{/if}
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

			{#if isInvoice && !fromBank && !paidByBank}
				<label class="check">
					<input type="checkbox" name="paid" value="1" bind:checked={paid} />
					{t.costs.alreadyPaid}
				</label>
				{#if paid}
					<DateField
						label={t.costs.paidDate}
						name="paidDate"
						value={values.paidDate}
						error={errors.paidDate}
						width="short"
						max={today}
						required
					/>
				{/if}
			{/if}

			{#if !fromBank && (!isInvoice || (paid && !paidByBank))}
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
	</div>
	<TypedWork {work} />
	<div class="ends">
		<button class="button" disabled={work.busy}>{t.save}</button>
		{#if draftable}
			<button class="button quiet" name="draft" value="1" disabled={work.busy}>
				{t.costs.saveDraft}
			</button>
		{/if}
		<a class="button quiet" href={back} {@attach work.cancels}>{t.cancel}</a>
		{#if discardable}
			<button
				class="button danger bin"
				name="discard"
				value="1"
				disabled={work.busy}
				aria-label={t.costs.discardDraft}
				title={t.costs.discardDraft}
			>
				<Trash2 size={20} aria-hidden="true" />
			</button>
		{/if}
	</div>
</form>

<style>
	.facts-form {
		padding: 20px;
	}
	.tray {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-content: start;
		gap: 12px;
		padding: 20px 20px 0;
	}
	.place {
		display: none;
	}
	.pick {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}
	.pick label {
		cursor: pointer;
	}
	/* On a phone the receipt is the first thing to do, with the whole width under the thumb. */
	.empty .pick label {
		width: 100%;
	}
	/* The field for the file is not shown; its button shows where the keyboard is. */
	.pick label:focus-within {
		outline: 2px solid var(--link);
		outline-offset: 2px;
	}
	.file {
		flex: 1 1 10rem;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.away {
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		border: 0;
		border-radius: var(--radius);
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.away:hover {
		color: var(--serious);
	}
	.view {
		display: grid;
	}
	.view :global(a) {
		justify-self: center;
	}
	.view :global(img) {
		max-height: 14rem;
	}
	.tray.over {
		background: var(--good-wash);
	}
	/* With room to spare: what is typed on the left, the receipt on a tray beside it. */
	@container page (min-width: 51rem) {
		.sheet {
			display: grid;
			grid-template-columns: minmax(0, 36rem) minmax(0, 1fr);
			overflow: clip;
		}
		.facts-form {
			grid-column: 1;
			grid-row: 1;
			padding: 24px 32px 28px;
		}
		.tray {
			grid-column: 2;
			grid-row: 1;
			padding: 16px;
			border-left: 1px solid var(--rule);
			background: color-mix(in srgb, var(--paper) 55%, var(--surface));
		}
		.view,
		.place {
			display: grid;
			position: sticky;
			top: calc(52px + var(--tap) + 36px);
		}
		.view :global(img) {
			max-height: calc(100vh - 220px);
		}
		.empty {
			align-content: stretch;
		}
		/* The empty tray takes the file: no second place for it here. */
		.spare {
			display: none;
		}
	}

	/* Two choices in one control. The radios lie over their half, unseen. */
	.kinds {
		display: grid;
		grid-template-columns: 1fr 1fr;
		justify-self: start;
		margin: 0 0 6px;
		padding: 3px;
		border: 0;
		border-radius: var(--radius);
		background: color-mix(in srgb, var(--ink) 8%, var(--surface));
	}
	.kinds label {
		position: relative;
		display: grid;
		place-items: center;
		min-height: calc(var(--tap) - 6px);
		padding: 0 18px;
		border-radius: calc(var(--radius) - 2px);
		color: var(--muted);
		font-weight: 500;
		cursor: pointer;
	}
	.kinds label:has(:checked) {
		background: var(--surface);
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.16);
		color: var(--ink);
		font-weight: 600;
	}
	.kinds label:has(:focus-visible) {
		outline: 2px solid var(--link);
		outline-offset: 1px;
	}
	.kinds input {
		position: absolute;
		inset: 0;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.warning {
		padding: 10px 12px;
		border: 1px solid var(--warn-edge);
		border-radius: var(--radius);
		background: var(--warn-wash);
	}
	.field {
		display: grid;
		gap: 6px;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--tap);
		cursor: pointer;
	}
	.check input {
		flex: none;
		width: 18px;
		height: 18px;
		margin: 0;
		accent-color: var(--action);
	}
	/* What belongs to the field above it stands right under it. */
	.worked,
	.meant {
		margin-top: -10px;
	}
	/* An answer as well as a question: it looks like a link and is as large as a button. */
	.meant {
		justify-self: start;
		min-height: var(--tap);
		padding: 0;
		border: 0;
		background: none;
		color: var(--link);
		font: inherit;
		text-align: left;
		text-decoration: underline;
		text-underline-offset: 3px;
		overflow-wrap: anywhere;
		cursor: pointer;
	}
	@container page (min-width: 40rem) {
		.worked,
		.meant,
		.warning,
		.facts-form > .check,
		.facts-form > .muted {
			margin-left: calc(var(--names) + 6px);
		}
		.worked,
		.meant {
			margin-top: -4px;
		}
		.meant {
			min-height: 0;
		}
	}
	select {
		appearance: none;
		width: 100%;
		min-height: var(--tap);
		padding: 0 34px 0 12px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background-color: var(--surface);
		background-image: var(--select-arrow);
		background-repeat: no-repeat;
		background-position: right 8px center;
		background-size: 20px;
		color: var(--ink);
		font: inherit;
	}
	select:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: -1px;
	}
	select[aria-invalid='true'] {
		border-color: var(--serious);
		box-shadow: inset 0 0 0 1px var(--serious);
	}
	.error {
		color: var(--serious);
		font-size: 0.9375rem;
	}
	.ends .bin {
		width: var(--tap);
		padding: 0;
	}
	@media (max-width: 599px) {
		.ends .bin {
			width: var(--tap);
			margin-left: auto;
		}
	}
</style>
