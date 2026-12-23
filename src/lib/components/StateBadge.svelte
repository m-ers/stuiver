<script lang="ts">
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { InvoiceState } from '#lib/invoice.ts';

	let { state }: { state: InvoiceState } = $props();
	const t = $derived(pageTexts());

	// The word carries the meaning; the colour helps to find it in a list. A credit note
	// and the invoice it took back share a colour: they belong together.
	const look: Record<InvoiceState, string> = {
		draft: 'draft',
		open: 'open',
		late: 'late',
		refund: 'refund',
		paid: 'paid',
		credited: 'credit',
		'credit-note': 'credit'
	};
</script>

<span class={['badge', look[state]]}>{t.invoices.states[state]}</span>
