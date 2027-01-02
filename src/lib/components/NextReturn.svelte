<script lang="ts">
	import { ChevronRight } from '@lucide/svelte';
	import { formatDate, type IsoDate } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import { periodKey, type Period, type PeriodState } from '#lib/vat-period.ts';
	import PeriodBadge from './PeriodBadge.svelte';

	/*
	  The VAT to think of: what it comes to and until when, leading to the return itself. The
	  first one is shown large. A filed return stays here until it is paid.
	*/
	type Return = Period & {
		state: PeriodState;
		/** The day it was filed; null while that still has to be done. */
		filedOn: IsoDate | null;
		/** Whole euros; below zero is money to get back. */
		total: number;
		due: IsoDate;
		daysLeft: number;
	};
	let { returns }: { returns: Return[] } = $props();
	const t = $derived(pageTexts());
	const o = $derived(t.overview);
	const vat = $derived(returns[0]!);

	const title = ({ filedOn, total }: Return) =>
		filedOn === null ? o.nextReturn : total < 0 ? o.vatToCome : o.vatToPay;
	function label({ filedOn, state, total }: Return) {
		const back = total < 0;
		if (filedOn !== null) return back ? t.vat.stillToCome : t.vat.stillToPay;
		if (state === 'running') return back ? o.toReceiveSoFar : o.toPaySoFar;
		return back ? t.vat.toReceive : t.vat.toPay;
	}
	const amount = ({ total }: Return) =>
		formatMoney(Math.abs(total) * 100, t.locale).replace(/,00$/, '');
	/** Nothing has to be done for a refund, so it has no last day. */
	const day = ({ filedOn, total, due }: Return) =>
		filedOn !== null && total < 0
			? t.vat.filedOn(formatDate(filedOn, t.locale))
			: t.vat.due(formatDate(due, t.locale));
	const hasDue = ({ filedOn, total }: Return) => filedOn === null || total > 0;
</script>

<div class="card">
	<a class="main" href="/vat/{periodKey(vat)}">
		<span class="head">
			<span class="title">{title(vat)}</span>
			<ChevronRight size={18} aria-hidden="true" />
		</span>
		<span class="period">{t.vat.periodName(vat)}</span>
		<span class="sum">
			<span class="muted">{label(vat)}</span>
			<span class="amount figures">{amount(vat)}</span>
		</span>
		<span class="foot">
			<span>{day(vat)}</span>
			{#if !hasDue(vat)}
				<!-- It comes by itself. -->
			{:else if vat.daysLeft >= 0}
				<span class="muted">{o.daysLeft(vat.daysLeft)}</span>
			{:else}
				<PeriodBadge state="late" />
			{/if}
		</span>
	</a>
	{#each returns.slice(1) as one (periodKey(one))}
		<a class="other" href="/vat/{periodKey(one)}">
			<span class="what">
				<span class="name">{title(one)}</span>
				<span class="muted">{t.vat.periodName(one)}</span>
				<span class={hasDue(one) && one.daysLeft < 0 ? 'late' : 'muted'}>{day(one)}</span>
			</span>
			<span class="what right">
				<span class="muted">{label(one)}</span>
				<span class="name figures">{amount(one)}</span>
			</span>
		</a>
	{/each}
</div>

<style>
	.card {
		display: flex;
		flex-direction: column;
	}
	a {
		color: var(--ink);
		text-decoration: none;
	}
	.main {
		flex: 1;
		display: flex;
		flex-direction: column;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.head :global(svg) {
		flex: none;
		color: var(--muted);
	}
	/* As the heading of the list next to it. */
	.title {
		font-size: 1.1875rem;
		font-weight: 650;
		line-height: 1.3;
	}
	.main:hover .title,
	.other:hover .what:first-child .name {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.period {
		margin-top: 2px;
		color: var(--muted);
	}
	.sum {
		display: grid;
		margin-block: auto;
		padding-block: 16px;
	}
	.amount {
		font-size: 2.75rem;
		font-weight: 750;
		line-height: 1.1;
		letter-spacing: -0.03em;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 2px 16px;
		padding-top: 12px;
		border-top: 1px solid var(--rule);
	}
	/* What comes after it is a line under it, not a second card. */
	.other {
		display: flex;
		justify-content: space-between;
		gap: 16px;
		margin-top: 12px;
		padding-top: 12px;
		border-top: 1px solid var(--rule);
		font-size: 0.9375rem;
	}
	.what {
		display: grid;
		align-content: start;
	}
	.right {
		text-align: right;
	}
	.name {
		font-size: 1.0625rem;
		font-weight: 650;
	}
	.late {
		color: var(--serious);
	}
</style>
