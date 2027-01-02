<script lang="ts">
	import { Copy, FileText, Pencil, Trash2 } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import DateField from '#lib/components/DateField.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Question from '#lib/components/Question.svelte';
	import ReceiptView from '#lib/components/ReceiptView.svelte';
	import ReceiptDrop from '#lib/components/ReceiptDrop.svelte';
	import TypedWork from '#lib/components/TypedWork.svelte';
	import { costState, MAX_RECEIPT_BYTES, PAID_WITH, RECEIPT_TYPES } from '#lib/cost.ts';
	import { shrinkPhoto } from '#lib/shrink-photo.ts';
	import { formatDate } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import { typedWork } from '#lib/typed-work.svelte.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());
	const cost = $derived(data.cost);
	const standing = $derived(costState(cost, data.today));
	const depreciation = $derived(data.depreciation);
	const money = (cents: number) => formatMoney(cents, t.locale);
	const receiptHref = $derived(`/costs/${cost.id}/receipt`);

	let asking = $state(false);

	// A file that was refused is not kept: there is nothing left of it to lose.
	const receiptWork = typedWork({
		refused: () => {
			if (input) input.value = '';
		}
	});
	let input = $state<HTMLInputElement>();
	let tooLarge = $state('');
	/** With scripts, choosing or dropping a file is all it takes. */
	let scripted = $state(false);
	$effect(() => {
		scripted = true;
	});

	/** Sends the file at once, a large photo made smaller first. */
	async function attach(file: File) {
		if (!input) return;
		tooLarge = '';
		const kept = await shrinkPhoto(file);
		if (kept.size > MAX_RECEIPT_BYTES) {
			input.value = '';
			tooLarge = t.costs.invalid.receiptTooLarge(MAX_RECEIPT_BYTES / 1024 / 1024);
			return;
		}
		const files = new DataTransfer();
		files.items.add(kept);
		input.files = files.files;
		input.form!.requestSubmit();
	}
</script>

<svelte:head>
	<title>{cost.supplier} – Stuiver</title>
</svelte:head>

<a class="back" href="/costs">{t.costs.title}</a>
<header>
	<div class="page-head">
		<div class="beside">
			<h1>{cost.supplier}</h1>
			<span class={['badge', standing]}>{t.costs.states[standing]}</span>
		</div>
	</div>
	<p class="muted">{formatDate(cost.date, t.locale)}</p>
</header>

{#if data.sameNumber}
	<Notice kind="warn"><p>{t.costs.sameNumber}</p></Notice>
{/if}
{#if form?.error}
	<Notice kind="serious"><p>{form.error}</p></Notice>
{/if}
{#if data.double}
	<Notice kind="warn"><p>{t.costs.possibleDouble}</p></Notice>
{/if}
{#if data.filed}
	<Notice kind="warn"><p>{t.vat.filedWarning}</p></Notice>
{/if}

<div class="parts">
	<div class="tools">
		<a class="button quiet" href="/costs/{cost.id}/edit">
			<Pencil size={18} aria-hidden="true" />
			{t.costs.change}
		</a>
		<a class="button quiet" href="/costs/new?copy={cost.id}">
			<Copy size={18} aria-hidden="true" />
			{t.costs.copy}
		</a>
		{#if cost.receipt}
			<!-- In a new window: opened from the home screen of a phone, the app has no way
			     back out of a file. -->
			<a class="button quiet" href={receiptHref} target="_blank" rel="noopener">
				<FileText size={18} aria-hidden="true" />
				{t.costs.viewReceipt}
			</a>
		{/if}
		<button
			type="button"
			class="button bin"
			aria-label={t.costs.delete}
			title={t.costs.delete}
			aria-haspopup="dialog"
			onclick={() => (asking = true)}
		>
			<Trash2 size={18} aria-hidden="true" />
		</button>
	</div>

	{#if asking}
		<Question tone="serious" title={t.costs.delete} onclose={() => (asking = false)}>
			<p>{t.costs.deleteQuestion}</p>
			{#if cost.receipt}<p>{t.costs.deleteWithReceipt}</p>{/if}
			<form class="answers" method="POST" action="?/delete">
				<button type="button" class="button quiet" onclick={() => (asking = false)}>
					{t.cancel}
				</button>
				<button class="button danger sure">{t.costs.deleteConfirm}</button>
			</form>
		</Question>
	{/if}

	<!-- On a wide screen the figures are on the left and the receipt on the right. -->
	<div class="sheet columns">
		<div class="figures-side">
			{#if cost.invoice && !cost.invoice.paidDate}
				<div class="owed">
					<p class={{ late: data.late }}>
						<strong>
							{standing === 'receive'
								? t.costs.states.receive
								: data.late
									? t.costs.lateSince(formatDate(cost.invoice.dueDate, t.locale))
									: t.costs.dueOn(formatDate(cost.invoice.dueDate, t.locale))}
						</strong>
					</p>
					<form method="POST" action="?/pay" {@attach enhance()}>
						<DateField
							label={standing === 'receive' ? t.costs.receivedDate : t.costs.paidDate}
							name="paidDate"
							value={form?.paidDate ?? data.today}
							width="short"
							max={data.today}
							required
						/>
						<div class="field">
							<label for="paid-with">{t.costs.paidWith}</label>
							<select id="paid-with" name="paidWith">
								{#each PAID_WITH as one (one)}
									<option value={one}>{t.costs.paidWithChoices[one]}</option>
								{/each}
							</select>
						</div>
						<button class="button">
							{standing === 'receive' ? t.costs.markReceived : t.costs.markPaid}
						</button>
					</form>
				</div>
			{/if}

			<dl>
				<div class="sum">
					<dt>{t.costs.amount}</dt>
					<dd class="figures">{money(cost.total)}</dd>
				</div>
				{#if data.owedHere}
					<div>
						<dt>{cost.deductibleVat === 0 ? t.costs.vatOwedOnly : t.costs.vatOwed}</dt>
						<dd class="figures">{money(cost.vatAmount)}</dd>
					</div>
				{:else if cost.vatAmount !== 0}
					<div>
						<dt>{t.costs.vatOnReceipt}</dt>
						<dd class="figures">{money(cost.vatAmount)}</dd>
					</div>
					<div>
						<dt>{t.costs.withoutVat}</dt>
						<dd class="figures">{money(data.base)}</dd>
					</div>
					{#if cost.deductibleVat !== cost.vatAmount}
						<div>
							<dt>{t.costs.vatDeductible}</dt>
							<dd class="figures">{money(cost.deductibleVat)}</dd>
						</div>
					{/if}
				{/if}
				<div class="next">
					<dt>{t.costs.category}</dt>
					<dd>{t.costs.categories[cost.category]}</dd>
				</div>
				{#if cost.invoice}
					<div>
						<dt>{t.costs.invoiceNumber}</dt>
						<dd>{cost.invoice.number || '–'}</dd>
					</div>
					<div>
						<dt>{t.costs.dueDate}</dt>
						<dd>{formatDate(cost.invoice.dueDate, t.locale)}</dd>
					</div>
					{#if cost.invoice.paidDate}
						<div>
							<dt>{t.costs.paidDate}</dt>
							<dd>{formatDate(cost.invoice.paidDate, t.locale)}</dd>
						</div>
					{/if}
				{/if}
				{#if !cost.invoice || cost.invoice.paidDate}
					<div>
						<dt>{t.costs.paidWith}</dt>
						<dd>{t.costs.paidWithChoices[cost.paidWith]}</dd>
					</div>
				{/if}
				{#if data.bank}
					<div>
						<dt>{t.menu.bank}</dt>
						<dd>
							<a href="/bank/{data.bank.id}">
								{t.bank.paidByBank(formatDate(data.bank.date, t.locale))}
							</a>
						</dd>
					</div>
				{/if}
				{#if cost.description}
					<div>
						<dt>{t.costs.description}</dt>
						<dd>{cost.description}</dd>
					</div>
				{/if}
			</dl>

			{#if data.lines.length > 0}
				<section aria-labelledby="link">
					<h2 id="link">{t.costs.linkBank}</h2>
					<p class="muted">{t.costs.linkExplained}</p>
					<form method="POST" action="?/link" {@attach enhance()}>
						<ul class="lines">
							{#each data.lines as line (line.id)}
								<li>
									<span>
										<strong>{line.name}</strong>
										<span class="muted">
											{formatDate(line.date, t.locale)}, {money(line.amount)}
										</span>
										<span class="muted">{line.description}</span>
									</span>
									<button class="button quiet" name="line" value={line.id}>{t.costs.link}</button>
								</li>
							{/each}
						</ul>
					</form>
				</section>
			{/if}

			{#if cost.invoice?.paidDate && !data.bank}
				<form method="POST" action="?/unpay" {@attach enhance()}>
					<button class="button quiet">{t.costs.markUnpaid}</button>
				</form>
			{/if}

			{#if depreciation}
				<section aria-labelledby="depreciation">
					<h2 id="depreciation">{t.costs.depreciation}</h2>
					<p class="muted">
						{t.costs.usedFor(depreciation.years)}{#if depreciation.residualValue}, {t.costs.residualValue.toLowerCase()}
							{money(depreciation.residualValue)}{/if}
					</p>
					<p>
						{t.costs.depreciatedSoFar(money(depreciation.soFar), money(depreciation.bookValue))}
					</p>
					<table>
						<thead>
							<tr>
								<th scope="col">{t.costs.depreciationYear}</th>
								<th scope="col">{t.costs.depreciation}</th>
								<th scope="col">{t.costs.bookValue}</th>
							</tr>
						</thead>
						<tbody>
							{#each depreciation.schedule as year (year.year)}
								<tr>
									<th scope="row">{year.year}</th>
									<td class="figures">{money(year.amount)}</td>
									<td class="figures">{money(year.bookValue)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
					{#if depreciation.limit}
						<p class="muted">{t.costs.yearlyLimit(depreciation.limit)}</p>
					{/if}
					<p class="muted">{t.costs.returnedThis}</p>
					<p class="muted">{t.costs.noDisposal}</p>
				</section>
			{/if}
		</div>

		<div class="tray">
			{#if cost.receipt}
				<ReceiptView
					src={receiptHref}
					type={cost.receipt.type}
					label={t.costs.receiptOf(cost.supplier)}
				/>
			{:else}
				<form
					class="attach"
					method="POST"
					action="?/receipt"
					enctype="multipart/form-data"
					{@attach receiptWork.form}
				>
					{#if scripted}
						<ReceiptDrop pick={() => input?.click()} drop={(file) => void attach(file)} />
					{:else}
						<p class="muted">{t.costs.noReceipt}</p>
					{/if}
					<input
						bind:this={input}
						class={{ sr: scripted }}
						type="file"
						name="receipt"
						accept={RECEIPT_TYPES.join(',')}
						tabindex={scripted ? -1 : undefined}
						aria-hidden={scripted ? 'true' : undefined}
						aria-label={t.costs.addReceipt}
						onchange={(event) => {
							const file = event.currentTarget.files?.[0];
							if (file) void attach(file);
						}}
					/>
					{#if !scripted}<button class="button">{t.save}</button>{/if}
					{#if tooLarge}<p class="problem" role="alert">{tooLarge}</p>{/if}
					<TypedWork work={receiptWork} />
					{#if receiptWork.notSent}<button class="button">{t.tryAgain}</button>{/if}
				</form>
			{/if}
		</div>
	</div>
</div>

<style>
	.lines {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 12px;
	}
	.lines li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		overflow-wrap: anywhere;
	}
	.lines li > span {
		display: grid;
		min-width: 0;
	}
	.lines .button {
		flex: none;
		overflow-wrap: normal;
	}
	.attach {
		display: grid;
		gap: 10px;
		justify-items: start;
	}
	.problem {
		color: var(--serious);
	}
	/* What is still to be paid comes first, and asks for the two things it needs. */
	.owed,
	.owed form {
		display: grid;
		gap: 10px;
	}
	.owed {
		padding-bottom: 20px;
		border-bottom: 1px solid var(--rule);
	}
	.owed form {
		--names: 6rem;
		--field-columns: var(--names) minmax(0, 1fr);
		--label-drop: calc((var(--tap) - 1.5em) / 2);
	}
	.owed .field {
		display: grid;
		gap: 6px;
	}
	.owed select {
		appearance: none;
		min-height: var(--tap);
		padding: 0 34px 0 12px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background: var(--surface) var(--select-arrow) no-repeat right 8px center / 20px;
		color: var(--ink);
		font: inherit;
	}
	.owed .button {
		justify-self: start;
	}
	@media (min-width: 600px) {
		.owed form {
			--names: 12rem;
		}
		.owed .button {
			margin-left: calc(var(--names) + 6px);
		}
	}
	.late {
		color: var(--serious);
	}
	header {
		display: grid;
		gap: 4px;
	}
	h1 {
		overflow-wrap: anywhere;
	}
	.parts {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 16px;
	}
	/* One sheet, as the form: the figures on the left, the receipt on a tray beside them. */
	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: start;
		overflow: clip;
	}
	.figures-side {
		padding: 20px;
	}
	.tray {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		padding: 16px;
		border-top: 1px solid var(--rule);
		background: color-mix(in srgb, var(--paper) 55%, var(--surface));
	}
	.tray :global(a) {
		justify-self: center;
	}
	/* A phone does not show a PDF inside a page: there it opens with the button above. */
	@media (max-width: 599px) {
		.tray:has(:global(iframe)) {
			display: none;
		}
	}
	@container page (min-width: 51rem) {
		.columns {
			grid-template-columns: minmax(0, 36rem) minmax(0, 1fr);
			align-items: stretch;
		}
		.figures-side {
			align-content: start;
			padding: 24px 32px 28px;
		}
		.tray {
			align-content: start;
			border-top: 0;
			border-left: 1px solid var(--rule);
		}
	}
	.figures-side,
	section {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 20px;
	}
	section {
		gap: 8px;
		padding-top: 20px;
		border-top: 1px solid var(--rule);
	}
	table {
		width: 100%;
		border-collapse: collapse;
	}
	th,
	td {
		padding: 8px 0 8px 12px;
		text-align: right;
		vertical-align: bottom;
	}
	th:first-child {
		padding-left: 0;
		text-align: left;
	}
	thead th {
		color: var(--muted);
		font-weight: 400;
		font-size: 0.9375rem;
	}
	tbody th {
		font-weight: 400;
	}
	tbody tr {
		border-top: 1px solid var(--rule);
	}
	/* Each figure right behind its name, as the fields of the form. */
	dl {
		display: grid;
		gap: 10px;
	}
	dl div {
		display: grid;
		grid-template-columns: min(10rem, 49%) minmax(0, 1fr);
		align-items: baseline;
		gap: 6px;
	}
	@media (min-width: 600px) {
		dl div {
			grid-template-columns: 12rem minmax(0, 1fr);
		}
	}
	dt {
		color: var(--muted);
	}
	dd {
		overflow-wrap: anywhere;
	}
	.sum dd {
		font-size: 1.75rem;
		font-weight: 700;
		line-height: 1.2;
		letter-spacing: -0.015em;
	}
	/* The amount and its VAT are one thing; what it was for is the next. */
	dl .next {
		margin-top: 10px;
		padding-top: 20px;
		border-top: 1px solid var(--rule);
	}
</style>
