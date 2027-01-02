<script lang="ts">
	import PeriodBadge from '#lib/components/PeriodBadge.svelte';
	import { formatDateShort } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());
	// The return is in whole euros.
	const euros = (amount: number) => formatMoney(amount * 100, t.locale).replace(/,00$/, '');

	type Row = (typeof data.periods)[number];
	/** What was filed is paid, or still to be paid; before that it is what the return comes to. */
	const amount = ({ payment, total }: Row) => payment?.amount ?? total;
	function label(period: Row) {
		const { state, filed, payment } = period;
		if (state === 'none' || payment?.state === 'paid') return '';
		const back = amount(period) < 0;
		if (payment?.state === 'open') return back ? t.vat.stillToCome : t.vat.stillToPay;
		if (filed) return back ? t.vat.claimed : t.vat.declared;
		return back ? t.vat.toReceive : t.vat.toPay;
	}
	function day({ state, filed, payment, due }: Row) {
		if (payment?.on) {
			return (payment.amount < 0 ? t.vat.receivedOn : t.vat.paidOn)(
				formatDateShort(payment.on, t.locale)
			);
		}
		const waits = filed ? payment?.state === 'open' && payment.amount > 0 : state !== 'none';
		return waits ? t.vat.due(formatDateShort(due, t.locale)) : '';
	}
	const late = ({ payment, due }: Row) =>
		payment?.state === 'open' && payment.amount > 0 && due < data.today;
</script>

<svelte:head>
	<title>{t.vat.title} – Stuiver</title>
</svelte:head>

<div class="page-head">
	<h1>{t.vat.title}</h1>
</div>

{#if data.kor}
	<section class="card kor">
		<p>
			{t.vat.korTurnover(
				data.kor.year,
				formatMoney(data.kor.turnover, t.locale),
				formatMoney(data.kor.limit, t.locale)
			)}
		</p>
		<meter min="0" max={data.kor.limit} value={data.kor.turnover}></meter>
		<p class="muted">
			{data.kor.exceeded
				? t.vat.korExceeded
				: t.vat.korRemaining(formatMoney(data.kor.remaining, t.locale))}
			{#if data.kor.exceeded}<a href="/settings/vat">{t.invoices.changeVatScheme}</a>{/if}
		</p>
	</section>
{/if}

<ul class="card">
	{#each data.periods as period (period.key)}
		<li>
			<a href="/vat/{period.key}">
				<span class="name">{t.vat.periodName(period)}</span>
				<span class={['day', late(period) ? 'late' : 'muted']}>{day(period)}</span>
				<span><PeriodBadge state={period.state} /></span>
				<span class="amount figures">
					<span class="muted label">{label(period)}</span>
					{euros(Math.abs(amount(period)))}
				</span>
			</a>
		</li>
	{/each}
</ul>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li + li {
		border-top: 1px solid var(--rule);
	}
	a {
		display: grid;
		/* Both sides give way on a small screen, so that nothing is printed over the other. */
		grid-template-columns: auto auto;
		justify-content: space-between;
		gap: 4px 12px;
		align-items: center;
		min-height: var(--row);
		padding: 10px 20px;
		color: var(--ink);
		text-decoration: none;
	}
	.name {
		font-weight: 650;
	}
	.late {
		color: var(--serious);
	}
	.day,
	.amount {
		justify-self: end;
		text-align: right;
	}
	.amount {
		font-weight: 600;
	}
	@container page (min-width: 46rem) {
		a {
			grid-template-columns: 1.2fr 1.6fr 1fr 12rem;
			padding-block: 0;
		}
		.day {
			justify-self: start;
			text-align: left;
		}
	}
	.label {
		font-weight: 400;
	}
	.kor {
		display: grid;
		gap: 8px;
	}
	meter {
		width: 100%;
		max-width: 30rem;
	}
</style>
