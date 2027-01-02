<script lang="ts">
	import Notice from '#lib/components/Notice.svelte';
	import PeriodBadge from '#lib/components/PeriodBadge.svelte';
	import { formatDate, formatDateShort } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());
	const quarter = $derived(data.result);
	// A filed period that needs, or had, a separate correction shows the corrected amounts.
	const figures = $derived(quarter.corrected ?? quarter.figures);
	const title = $derived(t.vat.periodName(quarter));
	const money = (cents: number) => formatMoney(cents, t.locale);
	// The return is in whole euros.
	const euros = (amount: number) => money(amount * 100).replace(/,00$/, '');

	/** The boxes in the order of the return of the Belastingdienst. */
	const rows = $derived([
		{ box: '1a', base: figures['1a'].base, vat: figures['1a'].vat },
		{ box: '1b', base: figures['1b'].base, vat: figures['1b'].vat },
		{ box: '1e', base: figures['1e'].base, vat: null },
		{ box: '2a', base: figures['2a'].base, vat: figures['2a'].vat },
		{ box: '4a', base: figures['4a'].base, vat: figures['4a'].vat },
		{ box: '4b', base: figures['4b'].base, vat: figures['4b'].vat },
		{ box: '5a', base: null, vat: figures['5a'].vat },
		{ box: '5b', base: null, vat: figures['5b'].vat }
	] as const);
	const outstanding = $derived(quarter.outstanding);
	// Sent along with a button, so that nothing is recorded that was not on the screen.
	const seen = $derived(JSON.stringify(quarter.filed ? quarter.corrected : figures));
</script>

<svelte:head>
	<title>{title} – Stuiver</title>
</svelte:head>

<a class="back" href="/vat">{t.vat.title}</a>
<header>
	<h1>{title}</h1>
	<p class="muted">
		{t.vat.range(formatDate(data.from, t.locale), formatDate(data.to, t.locale))}
	</p>
</header>

<div class="standing">
	<PeriodBadge state={quarter.state} />
	{#if quarter.filed}
		<span class="muted">{t.vat.filedOn(formatDate(quarter.filed.on, t.locale))}</span>
	{:else if quarter.state !== 'none'}
		<span class="muted">{t.vat.dueLong(formatDate(data.due, t.locale))}</span>
	{/if}
</div>

{#if data.stale}
	<Notice kind="warn"><p>{t.vat.stale}</p></Notice>
{/if}
{#if quarter.filed?.correctedOn}
	<p class="muted">{t.vat.correctedOn(formatDate(quarter.filed.correctedOn, t.locale))}</p>
{/if}
{#if outstanding}
	<Notice kind="warn">
		<p>{t.vat.changed(euros(outstanding.total))}</p>
		<p>
			{#if outstanding.carriedTo}
				{t.vat.correctNext(t.vat.periodName(outstanding.carriedTo))}
			{:else}
				{t.vat.correctYourself}
			{/if}
		</p>
	</Notice>
{/if}
{#each quarter.corrections as correction (t.vat.periodName(correction.period))}
	<p class="muted">
		{t.vat.includes(t.vat.periodName(correction.period), euros(correction.total))}
	</p>
{/each}
{#if quarter.drafts > 0}
	<Notice kind="warn"><p>{t.vat.drafts(quarter.drafts)}</p></Notice>
{/if}

{#if quarter.corrected}
	<p>{t.vat.correctedAmounts(euros(quarter.filed!.figures.total))}</p>
{/if}

<div class="columns">
	<div class="side">
		<section class="card">
			<table>
				<thead>
					<tr>
						<th scope="col">{t.vat.box}</th>
						<th scope="col" class="number">{t.vat.base}</th>
						<th scope="col" class="number">{t.vat.tax}</th>
					</tr>
				</thead>
				<tbody>
					{#each rows as row (row.box)}
						<tr>
							<th scope="row"><b>{row.box}</b> {t.vat.boxes[row.box]}</th>
							<td class="number figures">{row.base === null ? '' : euros(row.base)}</td>
							<td class="number figures">{row.vat === null ? '' : euros(row.vat)}</td>
						</tr>
					{/each}
				</tbody>
				<tfoot>
					<tr>
						<th scope="row">{figures.total < 0 ? t.vat.toReceive : t.vat.toPay}</th>
						<td></td>
						<td class="number figures"><span>{euros(Math.abs(figures.total))}</span></td>
					</tr>
				</tfoot>
			</table>
		</section>
		{#if data.over && !quarter.filed && quarter.state !== 'none'}
			<p class="muted">{t.vat.takeOver}</p>
		{/if}
		{#if data.over}
			<form class="actions" method="POST">
				<input type="hidden" name="seen" value={seen} />
				<input type="hidden" name="separate" value={quarter.filed?.separate ?? 0} />
				{#if !quarter.filed}
					<button class="button" formaction="?/file">{t.vat.markFiled}</button>
				{:else}
					{#if outstanding && !outstanding.carriedTo}
						<button class="button" formaction="?/correct">{t.vat.markCorrected}</button>
					{/if}
					{#if quarter.filed.correctedOn}
						<button class="button quiet" formaction="?/uncorrect">{t.vat.unmarkCorrected}</button>
					{:else if !quarter.filed.locked}
						<button class="button quiet" formaction="?/unfile">{t.vat.unmarkFiled}</button>
					{/if}
				{/if}
			</form>
		{/if}
	</div>

	<div class="side">
		<section class="card">
			<h2>{t.invoices.title}</h2>
			{#if quarter.sales.length === 0}
				<p class="muted">{t.vat.nothing}</p>
			{:else}
				<ul>
					{#each quarter.sales as sale (sale.id)}
						<li>
							<a href="/invoices/{sale.id}">
								<span>{sale.number} · {sale.name}</span>
								<span class="figures">{money(sale.vat)} {t.vat.short}</span>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
		<section class="card">
			<h2>{t.vat.costs}</h2>
			{#if quarter.purchases.length === 0}
				<p class="muted">{t.vat.nothing}</p>
			{:else}
				<ul>
					{#each quarter.purchases as cost (cost.id)}
						<li>
							<a href="/costs/{cost.id}">
								<span>{formatDateShort(cost.date, t.locale)} · {cost.name}</span>
								<span class="figures">{money(cost.vat)} {t.vat.short}</span>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</div>
</div>

<style>
	header {
		display: grid;
		gap: 4px;
	}
	.standing,
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}
	.columns,
	.side {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 20px;
		align-content: start;
	}
	@container page (min-width: 62rem) {
		.columns {
			grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
			align-items: start;
		}
	}
	table {
		width: 100%;
		border-collapse: collapse;
	}
	th,
	td {
		padding: 8px 0;
		text-align: left;
		vertical-align: top;
		font-weight: 400;
	}
	th + th,
	td {
		padding-left: 12px;
	}
	.number {
		text-align: right;
		white-space: nowrap;
	}
	thead th {
		color: var(--muted);
		font-size: 0.875rem;
		font-weight: 600;
	}
	tbody tr,
	tfoot tr {
		border-top: 1px solid var(--rule);
	}
	/* The outcome, closed off with a double line as in a cash book. */
	tfoot th,
	tfoot td {
		padding-top: 14px;
		font-weight: 700;
		vertical-align: baseline;
	}
	tfoot tr {
		border-top-color: var(--ink);
	}
	tfoot .number {
		font-size: 1.75rem;
		line-height: 1.2;
		letter-spacing: -0.02em;
	}
	tfoot .number span {
		padding-bottom: 3px;
		border-bottom: 3px double var(--ink);
	}
	ul {
		list-style: none;
		margin: 8px 0 0;
		padding: 0;
	}
	li + li {
		border-top: 1px solid var(--rule);
	}
	li a {
		display: flex;
		justify-content: space-between;
		gap: 16px;
		padding: 8px 0;
		color: var(--ink);
		text-decoration: none;
	}
	li span:first-child {
		overflow-wrap: anywhere;
	}
	li span:last-child {
		white-space: nowrap;
	}
</style>
