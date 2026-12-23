<script lang="ts">
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { InvoiceState } from '#lib/invoice.ts';

	let { state }: { state: InvoiceState } = $props();
	const t = $derived(pageTexts());

	// The word carries the meaning; the colour only helps to find it.
	const look: Record<InvoiceState, string> = {
		draft: '',
		open: 'plain',
		late: 'serious',
		paid: 'good',
		credited: '',
		'credit-note': ''
	};
</script>

<span class={['badge', look[state]]}>{t.invoices.states[state]}</span>
