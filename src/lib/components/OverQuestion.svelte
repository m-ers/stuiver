<script lang="ts">
	import type { Snippet } from 'svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney, type Cents } from '#lib/money.ts';
	import Question from './Question.svelte';

	/* Asked before an invoice gets more than is open on it. */
	type Props = {
		over: { number: string; open: Cents; amount: Cents }[];
		onclose: () => void;
		/** The buttons. */
		children: Snippet;
	};
	let { over, onclose, children }: Props = $props();
	const t = $derived(pageTexts());
	const money = (cents: number) => formatMoney(cents, t.locale);
</script>

<Question tone="caution" title={t.bank.moreThanOpenTitle} {onclose}>
	{#each over as one (one.number)}
		<p>{t.bank.moreThanOpen(one.number, money(one.open), money(one.amount))}</p>
	{/each}
	<p>
		{t.bank.moreThanOpenAfter(money(over.reduce((sum, one) => sum + one.amount - one.open, 0)))}
	</p>
	<div class="answers">{@render children()}</div>
</Question>
