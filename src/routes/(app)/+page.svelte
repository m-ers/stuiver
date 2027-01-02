<script lang="ts">
	import { ChevronLeft, ChevronRight, ReceiptText } from '@lucide/svelte';
	import InvoiceList from '#lib/components/InvoiceList.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import NextReturn from '#lib/components/NextReturn.svelte';
	import TodoList, { type Todo } from '#lib/components/TodoList.svelte';
	import YearChart from '#lib/components/YearChart.svelte';
	import { settingsFor } from '#lib/company.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());
	const o = $derived(t.overview);

	const result = $derived(data.turnover - data.costs);
	const money = (amount: number) => formatMoney(amount, t.locale);

	const todo = $derived.by(() => {
		const items: Todo[] = [];
		if (data.outstanding > 0) {
			items.push({
				href: '/invoices?show=open',
				name: o.openInvoices,
				note: data.late > 0 ? t.costs.owedLate(money(data.late)) : undefined,
				late: true,
				amount: money(data.outstanding)
			});
		}
		if (data.toPay.owed !== 0) {
			items.push({
				href: '/costs?show=open',
				name: t.costs.toPayTitle,
				note: data.toPay.late > 0 ? t.costs.owedLate(money(data.toPay.late)) : undefined,
				late: true,
				amount: money(data.toPay.owed)
			});
		}
		if (data.bankLines > 0) items.push({ href: '/bank', name: o.bankLines(data.bankLines) });
		if (data.drafts > 0) {
			items.push({
				href: '/costs?show=draft',
				name: t.costs.draftsWaiting(data.drafts),
				note: t.costs.draftFinish
			});
		}
		if (data.invoiceDrafts > 0) {
			items.push({
				href: '/invoices?show=draft',
				name: o.invoiceDrafts(data.invoiceDrafts),
				note: o.draftSend
			});
		}
		return items;
	});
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

{#if data.copyProblem}
	<Notice kind="serious"><p>{t.dataExport.copyFailed(t.disk[data.copyProblem])}</p></Notice>
{/if}

{#if data.companyMissing.length > 0}
	<Notice kind="warn">
		<p>{o.companyIncomplete}</p>
		<p><a href={settingsFor(data.companyMissing)}>{o.completeCompany}</a></p>
	</Notice>
{/if}

{#each data.toCorrect as period (period.key)}
	<p><a href="/vat/{period.key}">{o.toCorrect(t.vat.periodName(period))}</a></p>
{/each}

<!-- What has to be done stands first; how it is going comes after that. -->
<div class={{ first: true, both: data.vat.length > 0 && !data.empty }}>
	{#if data.vat.length > 0}
		<NextReturn returns={data.vat} />
	{/if}
	{#if !data.empty}
		<section class="card todo">
			<h2>{o.todo}</h2>
			{#if todo.length > 0}
				<TodoList items={todo} />
			{:else}
				<p class="muted">{o.nothingToDo}</p>
			{/if}
		</section>
	{/if}
</div>

{#if data.empty}
	<p class="muted">{o.nothingYet}</p>
	<p><a href="/year">{o.yearLink}</a></p>
{:else}
	<section class="deep">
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
		<div class="figures-and-chart">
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
			<InvoiceList invoices={data.openInvoices} today={data.today} amounts="open" />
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
	.first {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 20px;
	}
	.todo {
		align-content: start;
		gap: 4px;
		padding-bottom: 10px;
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
		font-size: 2.25rem;
		font-weight: 750;
		line-height: 1.15;
		letter-spacing: -0.025em;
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
		.both {
			grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
		}
		.figures-and-chart {
			grid-template-columns: minmax(14rem, 1fr) minmax(0, 2.6fr);
			gap: 40px;
		}
	}
</style>
