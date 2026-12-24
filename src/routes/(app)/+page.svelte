<script lang="ts">
	import { ChevronLeft, ChevronRight, ReceiptText } from '@lucide/svelte';
	import InvoiceList from '#lib/components/InvoiceList.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import PeriodBadge from '#lib/components/PeriodBadge.svelte';
	import YearChart from '#lib/components/YearChart.svelte';
	import { settingsFor } from '#lib/company.ts';
	import { formatDate } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());
	const o = $derived(t.overview);

	const result = $derived(data.turnover - data.costs);
	// The return is in whole euros.
	const euros = (amount: number) =>
		formatMoney(Math.abs(amount) * 100, t.locale).replace(/,00$/, '');
	const amountLabel = (total: number, running: boolean) =>
		total < 0
			? running
				? o.toReceiveSoFar
				: t.vat.toReceive
			: running
				? o.toPaySoFar
				: t.vat.toPay;
</script>

<svelte:head>
	<title>{o.title} – Stuiver</title>
</svelte:head>

<div class="page-head">
	<h1>{data.name ? o.greeting[data.partOfDay](data.name) : o.title}</h1>
	<div class="actions">
		<a class="button quiet" href="/costs/new">
			<ReceiptText size={18} aria-hidden="true" />{o.addReceipt}
		</a>
		<a class="button" href="/invoices/new">{t.invoices.add}</a>
	</div>
</div>

{#if data.companyMissing.length > 0}
	<Notice kind="warn">
		<p>{o.companyIncomplete}</p>
		<p><a href={settingsFor(data.companyMissing)}>{o.completeCompany}</a></p>
	</Notice>
{/if}

{#each data.toCorrect as period (period.key)}
	<p><a href="/vat/{period.key}">{o.toCorrect(t.vat.periodName(period))}</a></p>
{/each}

{#if data.vat}
	<a class="card vat" href="/vat/{data.vat.key}">
		<span class="muted">{o.nextReturn}</span>
		<span class="period">{t.vat.periodName(data.vat)}</span>
		<span>
			{t.vat.due(formatDate(data.vat.due, t.locale))}
			{#if data.vat.daysLeft >= 0}
				<span class="muted">({o.daysLeft(data.vat.daysLeft)})</span>
			{/if}
		</span>
		<span><PeriodBadge state={data.vat.state} /></span>
		<span class="sum">
			<span class="muted">{amountLabel(data.vat.total, data.vat.state === 'running')}</span>
			<span class="figures">{euros(data.vat.total)}</span>
		</span>
	</a>
{/if}

{#if data.drafts > 0}
	<a class="card vat" href="/costs?show=draft">
		<span class="period">{t.costs.draftsWaiting(data.drafts)}</span>
		<span class="sum muted">{t.costs.draftFinish}</span>
	</a>
{/if}

{#if data.toPay.owed !== 0}
	<a class="card vat" href="/costs?show=open">
		<span class="period">{t.costs.toPayTitle}</span>
		{#if data.toPay.late > 0}
			<span class="late">{t.costs.owedLate(formatMoney(data.toPay.late, t.locale))}</span>
		{/if}
		<span class="sum"><span class="figures">{formatMoney(data.toPay.owed, t.locale)}</span></span>
	</a>
{/if}

{#if data.empty}
	<p class="muted">{o.nothingYet}</p>
	<p><a href="/year">{o.yearLink}</a></p>
{:else}
	<section>
		<div class="page-head">
			<div class="stepper">
				{#if data.previous}
					<a
						href="/?period={data.previous}"
						aria-label={o.previousPeriod}
						data-sveltekit-reset="false"
					>
						<ChevronLeft size={20} aria-hidden="true" />
					</a>
				{/if}
				<h2>
					{data.period.unit === 'year' ? data.period.year : t.vat.periodName(data.period)}
				</h2>
				{#if data.next}
					<a href="/?period={data.next}" aria-label={o.nextPeriod} data-sveltekit-reset="false">
						<ChevronRight size={20} aria-hidden="true" />
					</a>
				{/if}
			</div>
			<nav aria-label={o.period}>
				{#each data.lengths as length (length.unit)}
					<a
						href="/?period={length.key}"
						aria-current={length.unit === data.period.unit ? 'true' : undefined}
						data-sveltekit-reset="false"
					>
						{o.lengths[length.unit]}
					</a>
				{/each}
			</nav>
		</div>
		<div class="card figures-and-chart">
			<div class="amounts">
				<dl>
					<div>
						<dt>{o.turnover}</dt>
						<dd class="figures">{formatMoney(data.turnover, t.locale)}</dd>
					</div>
					<div>
						<dt>{o.costs}</dt>
						<dd class="figures">{formatMoney(data.costs, t.locale)}</dd>
					</div>
					<div class="result">
						<dt>{result < 0 ? o.loss : o.profit}</dt>
						<dd class="figures">{formatMoney(Math.abs(result), t.locale)}</dd>
					</div>
				</dl>
				<p class="muted">
					{data.deductsVat ? o.withoutVat : ''}
					<a href="/year/{data.period.year}">{o.yearLink}</a>
				</p>
			</div>
			<YearChart months={data.months} year={data.period.year} selected={data.selected} />
		</div>
	</section>

	<section>
		<div class="page-head">
			<h2>{o.openInvoices}</h2>
			<a href="/invoices">{o.allInvoices}</a>
		</div>
		{#if data.openInvoices.length > 0}
			<p class="standing">
				<a href="/invoices?show=open">
					<span class="muted">{o.outstanding}</span>
					<span class="amount figures">{formatMoney(data.outstanding, t.locale)}</span>
				</a>
				{#if data.late > 0}
					<span class="late">
						{o.late}
						<span class="amount figures">{formatMoney(data.late, t.locale)}</span>
					</span>
				{/if}
			</p>
			<InvoiceList invoices={data.openInvoices} today={data.today} />
		{:else}
			<p class="muted">{o.noOpenInvoices}</p>
		{/if}
	</section>
{/if}

<style>
	section {
		display: grid;
		/* minmax(0, …): a long client name is cut off instead of widening the page. */
		grid-template-columns: minmax(0, 1fr);
		gap: 12px;
	}
	/* One line that leads to the return. */
	.vat {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 16px;
		padding-block: 14px;
		color: var(--ink);
		text-decoration: none;
	}
	.period {
		font-weight: 650;
	}
	.sum {
		margin-left: auto;
		display: flex;
		gap: 12px;
	}
	.sum .figures {
		font-weight: 700;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.stepper {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.stepper a {
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		border-radius: var(--radius);
		color: var(--ink);
	}
	.stepper a:hover {
		background: var(--surface);
	}
	nav {
		display: flex;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background: var(--surface);
		padding: 2px;
	}
	nav a {
		display: inline-flex;
		align-items: center;
		min-height: calc(var(--tap) - 8px);
		padding: 0 14px;
		border-radius: calc(var(--radius) - 3px);
		color: var(--muted);
		font-weight: 600;
		text-decoration: none;
	}
	nav a[aria-current] {
		background: var(--paper);
		color: var(--ink);
	}
	.figures-and-chart {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 24px;
	}
	/* The amounts stand as in a ledger: one under the other, the result under a line. */
	dl div {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 16px;
		padding: 6px 0;
	}
	dl .result {
		border-top: 1px solid var(--field-edge);
		margin-top: 4px;
		padding-top: 10px;
	}
	dt {
		color: var(--muted);
	}
	.result dt {
		color: var(--ink);
		font-weight: 650;
	}
	dd {
		font-weight: 600;
	}
	.result dd {
		font-size: 1.5rem;
		font-weight: 700;
	}
	.amounts {
		display: grid;
		align-content: space-between;
		gap: 12px;
	}
	.amounts p {
		font-size: 0.9375rem;
	}
	@container page (min-width: 46rem) {
		.figures-and-chart {
			grid-template-columns: minmax(14rem, 1fr) minmax(0, 2.6fr);
			gap: 40px;
		}
	}
	.standing {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 4px 28px;
	}
	.standing a {
		color: var(--ink);
		text-decoration: none;
	}
	.standing .amount {
		font-size: 1.25rem;
		font-weight: 700;
		margin-left: 8px;
	}
	.late {
		color: var(--serious);
	}
</style>
