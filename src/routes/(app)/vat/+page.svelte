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
		</p>
	</section>
{/if}

<ul class="card">
	{#each data.periods as period (period.key)}
		<li>
			<a href="/vat/{period.key}">
				<span class="name">{t.vat.periodName(period)}</span>
				<span class="muted due">
					{period.state === 'none' ? '' : t.vat.due(formatDateShort(period.due, t.locale))}
				</span>
				<span><PeriodBadge state={period.state} /></span>
				<span class="amount figures">
					{#if period.state !== 'none'}
						<span class="muted label">{period.total < 0 ? t.vat.toReceive : t.vat.toPay}</span>
					{/if}
					{euros(Math.abs(period.total))}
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
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 4px 16px;
		align-items: center;
		min-height: var(--row);
		padding: 10px 20px;
		color: var(--ink);
		text-decoration: none;
	}
	.name {
		font-weight: 650;
	}
	.amount {
		justify-self: end;
		font-weight: 600;
	}
	@container page (min-width: 46rem) {
		a {
			grid-template-columns: 1.2fr 1.6fr 1fr auto;
			padding-block: 0;
		}
		.amount {
			min-width: 7rem;
			text-align: right;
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
