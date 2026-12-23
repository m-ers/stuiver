<script lang="ts">
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney, type Cents } from '#lib/money.ts';

	type Props = {
		/** What clients still have to pay. */
		amount: Cents;
		/** The part of it that is past its due date. */
		late: Cents;
	};
	let { amount, late }: Props = $props();
	const t = $derived(pageTexts());
</script>

<div class="card">
	<p class="muted">{t.invoices.outstanding}</p>
	<p class="amount figures">{formatMoney(amount, t.locale)}</p>
	{#if late > 0}
		<p class="late figures">{t.invoices.lateAmount(formatMoney(late, t.locale))}</p>
	{/if}
</div>

<style>
	.amount {
		font-size: 2rem;
		font-weight: 700;
		line-height: 1.25;
		overflow-wrap: anywhere;
	}
	.late {
		color: var(--serious);
	}
</style>
