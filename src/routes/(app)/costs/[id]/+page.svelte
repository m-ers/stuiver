<script lang="ts">
	import { FileText, Pencil, Trash2 } from '@lucide/svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Question from '#lib/components/Question.svelte';
	import ReceiptView from '#lib/components/ReceiptView.svelte';
	import { formatDate } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());
	const cost = $derived(data.cost);
	const money = (cents: number) => formatMoney(cents, t.locale);
	const receiptHref = $derived(`/costs/${cost.id}/receipt`);

	let asking = $state(false);
</script>

<svelte:head>
	<title>{cost.supplier} – Stuiver</title>
</svelte:head>

<a class="back" href="/costs">{t.costs.title}</a>
<header>
	<h1>{cost.supplier}</h1>
	<p class="muted">{formatDate(cost.date, t.locale)}</p>
</header>

{#if data.filed}
	<Notice kind="warn"><p>{t.vat.filedWarning}</p></Notice>
{/if}

<div class="sheet">
	<div class="tools">
		<a class="button quiet" href="/costs/{cost.id}/edit">
			<Pencil size={20} aria-hidden="true" />
			{t.costs.change}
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
		<div class="card">
			<dl>
				<div>
					<dt>{t.costs.category}</dt>
					<dd>{t.costs.categories[cost.category]}</dd>
				</div>
				<div>
					<dt>{t.costs.paidWith}</dt>
					<dd>{t.costs.paidWithChoices[cost.paidWith]}</dd>
				</div>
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

		{#if cost.receipt}
			<ReceiptView
				src={receiptHref}
				type={cost.receipt.type}
				label={t.costs.receiptOf(cost.supplier)}
			/>
		{:else}
			<p class="muted">{t.costs.noReceipt}</p>
		{/if}
	</div>
</div>

<style>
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
