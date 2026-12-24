<script lang="ts">
	import { Copy, FileText, Pencil, Trash2 } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import DateField from '#lib/components/DateField.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Question from '#lib/components/Question.svelte';
	import ReceiptView from '#lib/components/ReceiptView.svelte';
	import ReceiptDrop from '#lib/components/ReceiptDrop.svelte';
	import { MAX_RECEIPT_BYTES, PAID_WITH, RECEIPT_TYPES } from '#lib/cost.ts';
	import { shrinkPhoto } from '#lib/shrink-photo.ts';
	import { formatDate } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());
	const cost = $derived(data.cost);
	const depreciation = $derived(data.depreciation);
	const money = (cents: number) => formatMoney(cents, t.locale);
	const receiptHref = $derived(`/costs/${cost.id}/receipt`);

	let asking = $state(false);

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
	<h1>{cost.supplier}</h1>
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

<div class="sheet">
	<div class="tools">
		<a class="button quiet" href="/costs/{cost.id}/edit">
			<Pencil size={20} aria-hidden="true" />
			{t.costs.change}
		</a>
		<a class="button quiet" href="/costs/new?copy={cost.id}">
			<Copy size={20} aria-hidden="true" />
			{t.costs.copy}
		</a>
		{#if cost.receipt}
			<!-- In a new window: opened from the home screen of a phone, the app has no way
			     back out of a file. -->
			<a class="button quiet" href={receiptHref} target="_blank" rel="noopener">
				<FileText size={20} aria-hidden="true" />
				{t.costs.viewReceipt}
			</a>
		{/if}
		<button
			type="button"
			class="button danger bin"
			aria-label={t.costs.delete}
			title={t.costs.delete}
			aria-haspopup="dialog"
			onclick={() => (asking = true)}
		>
			<Trash2 size={20} aria-hidden="true" />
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
	<div class="columns">
		<div class="figures-side">
			{#if cost.invoice && !cost.invoice.paidDate}
				<div class="card owed">
					<p class={{ late: data.late }}>
						<strong>
							{data.late
								? t.costs.lateSince(formatDate(cost.invoice.dueDate, t.locale))
								: t.costs.dueOn(formatDate(cost.invoice.dueDate, t.locale))}
						</strong>
					</p>
					<form method="POST" action="?/pay" {@attach enhance()}>
						<DateField
							label={t.costs.paidDate}
							name="paidDate"
							value={form?.paidDate ?? data.today}
							width="short"
							max={data.today}
							required
						/>
						<label>
							{t.costs.paidWith}
							<select name="paidWith">
								{#each PAID_WITH as one (one)}
									<option value={one}>{t.costs.paidWithChoices[one]}</option>
								{/each}
							</select>
						</label>
						<button class="button">{t.costs.markPaid}</button>
					</form>
				</div>
			{/if}

			<div class="card">
				<dl>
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
					<div>
						<dt>{t.costs.category}</dt>
						<dd>{t.costs.categories[cost.category]}</dd>
					</div>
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
				</dl>
			</div>

			{#if data.lines.length > 0}
				<section class="card" aria-labelledby="link">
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
				{@attach enhance()}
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
			</form>
		{/if}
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
	.attach {
		display: grid;
		gap: 10px;
		justify-items: start;
	}
	.problem {
		color: var(--serious);
	}
	.owed,
	.owed form {
		display: grid;
		gap: 12px;
		justify-items: start;
	}
	.owed label {
		display: grid;
		gap: 6px;
		font-weight: 600;
	}
	.owed select {
		min-height: var(--tap);
		padding: 0 14px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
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
	.sheet {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 20px;
	}
	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 20px;
		align-items: start;
	}
	@container page (min-width: 62rem) {
		.columns {
			grid-template-columns: minmax(20rem, 30rem) minmax(0, 1fr);
			gap: 32px;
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
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}
	/* Removing stands apart from the rest, at the far end. */
	.bin {
		margin-left: auto;
		width: var(--tap);
		padding: 0;
	}
	/* On a phone the three actions stay on one row; the narrowest has no room for icons. */
	@media (max-width: 599px) {
		.tools .button {
			padding: 0 14px;
		}
		.tools .bin {
			padding: 0;
		}
	}
	@media (max-width: 359px) {
		.tools {
			gap: 8px;
		}
		.tools a.button {
			padding: 0 10px;
		}
		.tools a :global(svg) {
			display: none;
		}
	}
	dl {
		margin: 0;
		display: grid;
	}
	dl div {
		display: flex;
		justify-content: space-between;
		gap: 24px;
		padding: 10px 0;
	}
	dl div + div {
		border-top: 1px solid var(--rule);
	}
	dl div:first-child {
		padding-top: 0;
	}
	dl div:last-child {
		padding-bottom: 0;
	}
	dt {
		color: var(--muted);
	}
	dd {
		margin: 0;
		text-align: right;
		overflow-wrap: anywhere;
	}
	.sum dd {
		font-weight: 650;
	}
</style>
