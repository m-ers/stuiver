<script lang="ts">
	import { enhance } from '$app/forms';
	import DateField from '#lib/components/DateField.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Question from '#lib/components/Question.svelte';
	import PeriodBadge from '#lib/components/PeriodBadge.svelte';
	import { formatDate, formatDateShort } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import { CORRECTION_PAGE } from '#lib/tax/vat-return.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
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
	/** What the return itself came to: to be paid, or below zero to come back. */
	const payment = $derived(quarter.filed?.payment);
	const incoming = $derived((payment?.amount ?? 0) < 0);
	const paid = $derived(
		payment?.on && (incoming ? t.vat.receivedOn : t.vat.paidOn)(formatDate(payment.on, t.locale))
	);
	const late = $derived(!incoming && data.due < data.today);
	/** The table then holds more than the return that was filed. */
	const afterCorrection = $derived(Boolean(quarter.corrected || quarter.filed?.correctedOn));
	const outcome = $derived.by(() => {
		if (afterCorrection) return t.vat.correctedTotal;
		const back = figures.total < 0;
		if (quarter.filed) return back ? t.vat.claimed : t.vat.declared;
		return back ? t.vat.toReceive : t.vat.toPay;
	});
	const unpay = $derived(
		payment?.state === 'unknown'
			? incoming
				? t.vat.notReceived
				: t.vat.notPaid
			: incoming
				? t.vat.unmarkReceived
				: t.vat.unmarkPaid
	);

	/** What of this period still has to be worked on before the return is complete. */
	const waiting = $derived(
		[
			{
				count: quarter.drafts,
				href: '/invoices?show=draft',
				text: t.overview.invoiceDrafts(quarter.drafts)
			},
			...(data.over && !quarter.filed && quarter.state !== 'none'
				? [
						{
							count: quarter.costDrafts,
							href: '/costs?show=draft',
							text: t.costs.draftsWaiting(quarter.costDrafts)
						},
						{
							count: quarter.bankLines,
							href: '/bank',
							text: t.overview.bankLines(quarter.bankLines)
						}
					]
				: [])
		].filter((one) => one.count > 0)
	);

	let asking = $state(false);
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
		{#if payment && paid}
			{#if payment.bankLineId}
				<a href="/bank/{payment.bankLineId}">{paid}</a>
			{:else}
				<span class="muted">{paid}</span>
			{/if}
		{/if}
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
				{#if outstanding.total > 0}{t.vat.correctPayLater}{/if}
				<!-- The address of Stuiver is not sent along. -->
				<a href={CORRECTION_PAGE} target="_blank" rel="noreferrer">{t.vat.correctExplained}</a>
			{/if}
		</p>
		<button
			type="button"
			class="button quiet declared"
			aria-haspopup="dialog"
			onclick={() => (asking = true)}
		>
			{t.vat.declaredAlready}
		</button>
	</Notice>
	{#if asking}
		<Question tone="caution" title={t.vat.declaredAlready} onclose={() => (asking = false)}>
			<p>{t.vat.declaredQuestion(title, euros(outstanding.total))}</p>
			<form class="answers" method="POST" action="?/declared">
				<input type="hidden" name="seen" value={JSON.stringify(outstanding.difference)} />
				<button type="button" class="button quiet" onclick={() => (asking = false)}>
					{t.cancel}
				</button>
				<button class="button caution">{t.vat.declaredConfirm}</button>
			</form>
		</Question>
	{/if}
{/if}
{#each quarter.corrections as correction (t.vat.periodName(correction.period))}
	<p class="muted">
		{t.vat.includes(t.vat.periodName(correction.period), euros(correction.total))}
	</p>
{/each}
{#if waiting.length > 0}
	<Notice kind="warn">
		<p>{t.vat.waiting}</p>
		<ul class="waiting">
			{#each waiting as one (one.href)}
				<li><a href={one.href}>{one.text}</a></li>
			{/each}
		</ul>
	</Notice>
{/if}
{#if form?.error}
	<Notice kind="serious"><p>{form.error}</p></Notice>
{/if}

<div class="columns">
	<div class="side">
		<section class="card">
			{#if payment?.state === 'open'}
				<div class="owed">
					<p class="due">
						<strong>{incoming ? t.vat.stillToCome : t.vat.stillToPay}</strong>
						<strong class="figures">{euros(Math.abs(payment.amount))}</strong>
					</p>
					{#if !incoming}
						<p class={late ? 'late' : 'muted'}>
							{(late ? t.vat.payLate : t.vat.payBy)(formatDate(data.due, t.locale))}
						</p>
					{/if}
					<form method="POST" action="?/pay" {@attach enhance()}>
						<DateField
							label={incoming ? t.vat.receivedDate : t.vat.paidDate}
							name="paidDate"
							value={form?.paidDate ?? data.today}
							width="short"
							max={data.today}
							required
						/>
						<button class="button">{incoming ? t.vat.markReceived : t.vat.markPaid}</button>
					</form>
				</div>
			{/if}
			{#if quarter.corrected}
				<p>{t.vat.correctedAmounts}</p>
			{/if}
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
				<!-- Over two columns: the large amount leaves room for its label on a small screen. -->
				<tfoot>
					<tr>
						<th scope="row">{outcome}</th>
						<td class="number figures" colspan="2">
							<!-- Beside "Totaal na correctie" only the sign says which way the money goes. -->
							<span>{euros(afterCorrection ? figures.total : Math.abs(figures.total))}</span>
						</td>
					</tr>
					{#if quarter.corrected && outstanding}
						<tr class="before">
							<th scope="row">{t.vat.filedBefore}</th>
							<td class="number figures" colspan="2">{euros(quarter.filed!.figures.total)}</td>
						</tr>
						<tr class="difference">
							<th scope="row">{outstanding.total < 0 ? t.vat.moneyBack : t.vat.moreToPay}</th>
							<td class="number figures" colspan="2">{euros(Math.abs(outstanding.total))}</td>
						</tr>
					{/if}
				</tfoot>
			</table>
		</section>
		{#if data.over && !quarter.filed && quarter.state !== 'none'}
			<p class="muted">{t.vat.takeOver}</p>
		{/if}
		{#if data.privateUse}
			<p class="muted">{t.vat.privateUse}</p>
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
					{:else if !quarter.filed.locked && payment?.state !== 'paid'}
						<button class="button quiet" formaction="?/unfile">{t.vat.unmarkFiled}</button>
					{/if}
					{#if payment && payment.state !== 'open' && !payment.bankLineId}
						<button class="button quiet" formaction="?/unpay">{unpay}</button>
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
	/* What is still to be paid comes first, as on a purchase invoice. */
	.owed {
		display: grid;
		gap: 10px;
		margin-bottom: 12px;
		padding-bottom: 20px;
		border-bottom: 1px solid var(--rule);
	}
	.owed .due {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 16px;
		font-size: 1.1875rem;
	}
	.owed form {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: 12px;
	}
	.late {
		color: var(--serious);
	}
	.declared {
		margin-top: 10px;
	}
	/* Under the corrected total: what was filed, and what is left between the two. */
	tfoot .before,
	tfoot .difference {
		border-top-color: var(--rule);
	}
	tfoot tr:is(.before, .difference) :is(th, td) {
		padding-top: 10px;
		font-size: inherit;
		letter-spacing: normal;
	}
	tfoot tr.before :is(th, td) {
		font-weight: 400;
	}
	.waiting {
		margin: 0;
	}
	.waiting li + li {
		border: 0;
	}
	.waiting a {
		display: inline;
		padding: 0;
		color: var(--link);
		text-decoration: underline;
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
