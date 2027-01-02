<script lang="ts">
	import { ChevronRight } from '@lucide/svelte';
	import { formatDate, type IsoDate } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import { periodKey, type Period, type PeriodState } from '#lib/vat-period.ts';
	import PeriodBadge from './PeriodBadge.svelte';

	/* The next VAT return: what it comes to and until when, leading to the return itself. */
	type Props = {
		vat: Period & {
			state: PeriodState;
			/** Whole euros; below zero is money to get back. */
			total: number;
			due: IsoDate;
			daysLeft: number;
		};
	};
	let { vat }: Props = $props();
	const t = $derived(pageTexts());
	const o = $derived(t.overview);

	const running = $derived(vat.state === 'running');
	const label = $derived(
		vat.total < 0
			? running
				? o.toReceiveSoFar
				: t.vat.toReceive
			: running
				? o.toPaySoFar
				: t.vat.toPay
	);
	const amount = $derived(formatMoney(Math.abs(vat.total) * 100, t.locale).replace(/,00$/, ''));
</script>

<a class="card" href="/vat/{periodKey(vat)}">
	<span class="head">
		<span class="title">{o.nextReturn}</span>
		<ChevronRight size={18} aria-hidden="true" />
	</span>
	<span class="period">{t.vat.periodName(vat)}</span>
	<span class="sum">
		<span class="muted">{label}</span>
		<span class="amount figures">{amount}</span>
	</span>
	<span class="foot">
		<span>{t.vat.due(formatDate(vat.due, t.locale))}</span>
		{#if vat.daysLeft >= 0}
			<span class="muted">{o.daysLeft(vat.daysLeft)}</span>
		{:else}
			<PeriodBadge state={vat.state} />
		{/if}
	</span>
</a>

<style>
	a {
		display: flex;
		flex-direction: column;
		color: var(--ink);
		text-decoration: none;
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
	a:hover .title {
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
</style>
