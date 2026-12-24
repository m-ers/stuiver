<script lang="ts">
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney, type Cents } from '#lib/money.ts';

	type Props = {
		/** What the amount is; what clients still have to pay when left out. */
		label?: string;
		/** What clients still have to pay, or what is still to be paid to suppliers. */
		amount: Cents;
		/** The part of it that is past its due date. */
		late: Cents;
	};
	let { label, amount, late }: Props = $props();
	const t = $derived(pageTexts());
</script>

<p class="standing">
	<span class="muted">{label ?? t.invoices.outstanding}</span>
	<span class="amount figures">{formatMoney(amount, t.locale)}</span>
	{#if late > 0}
		<span class="late figures">{t.invoices.lateAmount(formatMoney(late, t.locale))}</span>
	{/if}
</p>

<style>
	/* One line of figures, not a block of its own: the list under it is the subject. */
	.standing {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 2px 12px;
	}
	.amount {
		font-size: 1.5rem;
		font-weight: 700;
		letter-spacing: -0.01em;
	}
	.late {
		color: var(--serious);
	}
</style>
