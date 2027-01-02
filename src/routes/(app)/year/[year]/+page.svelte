<script lang="ts">
	import { pageTexts } from '#lib/i18n/page.ts';
	import { accountName } from '#lib/ledger/accounts.ts';
	import type { AccountAmount } from '#lib/ledger/year.ts';
	import { formatMoney, type Cents } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());
	const y = $derived(t.year);
	const o = $derived(data.overview);

	const name = (row: AccountAmount) =>
		row.account === 'bank' ? y.bankBooked : accountName(row.account, t);
	const named = (rows: AccountAmount[]) =>
		rows.map((row) => ({ name: name(row), amount: row.amount }));
</script>

<svelte:head>
	<title>{y.title(data.year)} – Stuiver</title>
</svelte:head>

{#snippet rows(list: { name: string; amount: Cents }[])}
	{#each list as row (row.name)}
		<tr>
			<th scope="row">{row.name}</th>
			<td class="figures">{formatMoney(row.amount, t.locale)}</td>
		</tr>
	{/each}
{/snippet}

{#snippet group(title: string)}
	<tr class="group-head"><th scope="colgroup" colspan="2">{title}</th></tr>
{/snippet}

{#snippet sum(title: string, amount: Cents, kind: string)}
	<tr class={kind}>
		<th scope="row">{title}</th>
		<td class="figures">{formatMoney(amount, t.locale)}</td>
	</tr>
{/snippet}

<div class="page-head">
	<h1>{y.title(data.year)}</h1>
	<a class="button quiet" href="/year/{data.year}/journal">{y.journal}</a>
</div>

{#if data.years.length > 1}
	<nav aria-label={y.years}>
		{#each data.years as year (year)}
			<a href="/year/{year}" aria-current={year === data.year ? 'page' : undefined}>{year}</a>
		{/each}
	</nav>
{/if}

<dl class="deep outcome">
	<div>
		<dt>{y.turnover}</dt>
		<dd class="figures">{formatMoney(o.revenueTotal, t.locale)}</dd>
	</div>
	<div>
		<dt>{y.costs}</dt>
		<dd class="figures">{formatMoney(o.expenseTotal, t.locale)}</dd>
	</div>
	<div class="result">
		<dt>{o.result < 0 ? y.loss : y.profit}</dt>
		<dd class="figures">{formatMoney(Math.abs(o.result), t.locale)}</dd>
	</div>
</dl>

<section>
	<h2>{y.profitAndLoss}</h2>
	<table>
		<tbody>
			{@render group(y.turnover)}
			{@render rows(named(o.revenue))}
			{#if o.revenue.length === 0}
				<tr><td class="none" colspan="2">{y.noTurnover}</td></tr>
			{/if}
			{@render sum(y.turnoverTotal, o.revenueTotal, 'subtotal')}
		</tbody>
		<tbody>
			{@render group(y.costs)}
			{@render rows(named(o.expenses))}
			{#if o.expenses.length === 0}
				<tr><td class="none" colspan="2">{y.noCosts}</td></tr>
			{/if}
			{@render sum(y.costsTotal, o.expenseTotal, 'subtotal')}
		</tbody>
		<tfoot>
			{@render sum(o.result < 0 ? y.loss : y.profit, Math.abs(o.result), 'total')}
		</tfoot>
	</table>
</section>

<section>
	<h2>{data.over ? y.balanceOn(data.year) : y.balanceSoFar}</h2>
	<p class="muted">{y.incomplete}</p>
	<div class="balance">
		<table>
			<caption>{y.assets}</caption>
			<tbody>
				{@render rows(named(o.assets))}
				{#if o.vatDue < 0}
					{@render rows([{ name: y.vatToReceive, amount: -o.vatDue }])}
				{/if}
			</tbody>
			<tfoot>{@render sum(y.total, o.assetsTotal, 'total')}</tfoot>
		</table>
		<table>
			<caption>{y.equityAndLiabilities}</caption>
			<tbody>
				{@render group(y.equity)}
				{#if o.openingBalance !== 0}
					{@render rows([{ name: y.openingBalance, amount: o.openingBalance }])}
				{/if}
				{#if o.privatePutIn !== 0}
					{@render rows([{ name: y.privatePutIn, amount: o.privatePutIn }])}
				{/if}
				{#if o.earlierResult !== 0}
					{@render rows([{ name: y.earlierResult, amount: o.earlierResult }])}
				{/if}
				{@render rows([{ name: y.result(data.year), amount: o.result }])}
			</tbody>
			{#if o.liabilities.length > 0 || o.vatDue > 0}
				<tbody>
					{@render group(y.liabilities)}
					{@render rows(named(o.liabilities))}
					{#if o.vatDue > 0}
						{@render rows([{ name: y.vatToPay, amount: o.vatDue }])}
					{/if}
				</tbody>
			{/if}
			<tfoot>{@render sum(y.total, o.equityTotal + o.liabilitiesTotal, 'total')}</tfoot>
		</table>
	</div>
</section>

<style>
	section {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 10px;
	}
	nav {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	nav a {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		padding: 0 14px;
		border-radius: var(--radius);
		color: var(--muted);
		font-weight: 600;
		text-decoration: none;
	}
	nav a[aria-current] {
		background: var(--surface);
		color: var(--ink);
		box-shadow: inset 0 0 0 1px var(--rule);
	}
	/* The year in three amounts, before the lines it is made of. */
	.outcome {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 16px 32px;
	}
	.outcome dt {
		color: var(--muted);
	}
	.outcome dd {
		font-size: 1.375rem;
		font-weight: 650;
		line-height: 1.25;
	}
	.outcome .result {
		grid-column: 1 / -1;
		padding-top: 14px;
		border-top: 1px solid var(--field-edge);
	}
	.outcome .result dd {
		font-size: 2.25rem;
		font-weight: 750;
		letter-spacing: -0.025em;
	}
	@container page (min-width: 46rem) {
		.outcome {
			grid-template-columns: auto auto 1fr;
			gap: 56px;
			align-items: end;
			padding: 20px 24px;
		}
		.outcome .result {
			grid-column: auto;
			justify-self: end;
			padding: 0;
			border: 0;
			text-align: right;
		}
	}
	.balance {
		display: grid;
		align-items: start;
		grid-template-columns: minmax(0, 1fr);
		gap: 20px;
	}
	@container page (min-width: 52rem) {
		.balance {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		}
	}
	table {
		width: 100%;
		border-collapse: separate;
		border-spacing: 0;
		background: var(--surface);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
	}
	caption {
		text-align: left;
		font-weight: 650;
		padding: 0 0 6px;
	}
	th,
	td {
		height: calc(var(--row) - 8px);
		padding: 4px 20px;
		text-align: left;
		font-weight: 400;
	}
	td {
		text-align: right;
		white-space: nowrap;
	}
	tr + tr > *,
	tbody + tbody > tr:first-child > *,
	tbody + tfoot > tr > * {
		border-top: 1px solid var(--rule);
	}
	.group-head th {
		color: var(--muted);
		font-size: 0.875rem;
		font-weight: 600;
		height: 36px;
	}
	.none {
		text-align: left;
		color: var(--muted);
	}
	.subtotal > * {
		font-weight: 650;
	}
	.total > * {
		font-weight: 700;
		background: color-mix(in srgb, var(--paper) 60%, var(--surface));
		vertical-align: middle;
	}
	.total th {
		border-bottom-left-radius: var(--radius-card);
	}
	.total td {
		border-bottom-right-radius: var(--radius-card);
	}
</style>
