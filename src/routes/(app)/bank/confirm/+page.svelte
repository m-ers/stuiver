<script lang="ts">
	import { ArrowRight } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import Notice from '#lib/components/Notice.svelte';
	import { formatDateShort } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());
	const money = (cents: number) => formatMoney(cents, t.locale);
	const day = (date: string) => formatDateShort(date, t.locale);

	let ticked = $state(untrack(() => data.rows.map((row) => row.value)));
	let busy = $state(false);

	/** What is booked, and under it what it can be checked by. */
	function what({ amount, invoice, cost }: (typeof data.rows)[number]) {
		const detail = cost
			? [day(cost.date), cost.number || cost.description]
			: [
					invoice.clientName,
					invoice.paymentId ? t.bank.recordedPayment(day(invoice.date)) : day(invoice.date),
					amount < 0 && t.bank.clientRefund
				];
		return {
			title: cost ? t.bank.booked.cost(cost.supplier) : t.invoices.invoiceTitle(invoice.number),
			detail: detail.filter(Boolean).join(' · ')
		};
	}
</script>

<svelte:head>
	<title>{t.bank.checkTitle} – Stuiver</title>
</svelte:head>

<a class="back" href="/bank">{t.bank.title}</a>
<form
	class="work"
	method="POST"
	{@attach enhance(() => {
		busy = true;
		return async ({ update }) => {
			await update({ reset: false });
			busy = false;
		};
	})}
>
	<h1>{t.bank.checkTitle}</h1>
	{#if form?.error}
		<Notice kind="serious"><p>{form.error}</p></Notice>
	{/if}
	<p class="muted">{data.rows.length > 0 ? t.bank.checkExplained : t.bank.noneToCheck}</p>
	{#if data.rows.length > 0}
		<div class="sheet">
			<div class="head" aria-hidden="true">
				<span></span>
				<span>{t.bank.columns.date}</span>
				<span>{t.bank.columns.name}</span>
				<span>{t.bank.columnProposal}</span>
				<span class="amount">{t.bank.columns.amount}</span>
			</div>
			<ul>
				{#each data.rows as row (row.value)}
					{const { title, detail } = $derived(what(row))}
					<li>
						<label class={{ off: !ticked.includes(row.value) }}>
							<input
								type="checkbox"
								name="line"
								value={row.value}
								bind:group={ticked}
								onkeydown={(event) => {
									// Enter would send the form from here, and so book all that is ticked.
									if (event.key === 'Enter') event.preventDefault();
								}}
							/>
							<span class="date muted">{day(row.date)}</span>
							<span class="who">
								<span class="name">{row.name || row.description || t.bank.noName}</span>
								{#if row.name && row.description}
									<span class="text muted">{row.description}</span>
								{/if}
							</span>
							<span class="what">
								<ArrowRight size={16} aria-hidden="true" />
								<span>
									<span>{title}</span>
									<span class="text muted">{detail}</span>
								</span>
							</span>
							<span class={['amount figures', { incoming: row.amount > 0 }]}>
								{row.amount > 0 ? '+ ' : ''}{money(row.amount)}
							</span>
						</label>
					</li>
				{/each}
			</ul>
		</div>
		<div class="ends">
			<button class="button" disabled={busy}>{t.bank.bookTicked(ticked.length)}</button>
			<a class="button quiet" href="/bank">{t.cancel}</a>
		</div>
	{/if}
</form>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li + li {
		border-top: 1px solid var(--rule);
	}
	.head {
		display: none;
	}
	label {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		grid-template-areas: 'tick name amount' '. text text' '. date date' '. what what';
		align-items: start;
		gap: 2px 14px;
		padding: 12px 16px;
		cursor: pointer;
	}
	label:hover {
		background: color-mix(in srgb, var(--paper) 60%, var(--surface));
	}
	input {
		grid-area: tick;
		width: 22px;
		height: 22px;
		margin: 2px 0 0;
		accent-color: var(--action);
	}
	.date {
		grid-area: date;
		font-size: 0.9375rem;
	}
	.who {
		display: contents;
	}
	.name {
		grid-area: name;
		font-weight: 600;
	}
	.who .text {
		grid-area: text;
	}
	.name,
	.text {
		overflow-wrap: anywhere;
	}
	.text {
		font-size: 0.9375rem;
	}
	.what {
		grid-area: what;
		display: flex;
		gap: 8px;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.what > span {
		display: grid;
		min-width: 0;
	}
	.what :global(svg) {
		flex: none;
		margin-top: 0.3em;
		color: var(--muted);
	}
	.amount {
		grid-area: amount;
		text-align: right;
		white-space: nowrap;
		font-weight: 600;
	}
	.incoming {
		color: var(--good);
	}
	/* What is left out steps back, so what is booked can be seen at a glance. */
	.off > :not(input, .who),
	.off > .who > * {
		opacity: 0.5;
	}
	@container page (min-width: 51rem) {
		.head,
		label {
			display: grid;
			grid-template-columns: 22px 7rem minmax(0, 1fr) minmax(0, 1.2fr) 7.5rem;
			grid-template-areas: 'tick date who what amount';
			align-items: center;
			gap: 16px;
			min-height: var(--row);
			padding: 7px 20px;
		}
		.head {
			grid-template-areas: none;
			min-height: 36px;
			padding-block: 0;
			border-bottom: 1px solid var(--rule);
			color: var(--muted);
			font-size: 0.875rem;
			font-weight: 500;
		}
		.head .amount {
			grid-area: auto;
			font-weight: inherit;
		}
		input {
			width: 18px;
			height: 18px;
			margin: 0;
		}
		.date {
			font-size: inherit;
		}
		.who {
			display: grid;
			grid-area: who;
			min-width: 0;
		}
		.who :is(.name, .text) {
			grid-area: auto;
		}
	}
</style>
