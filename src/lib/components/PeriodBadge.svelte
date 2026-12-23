<script lang="ts">
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { PeriodState } from '#lib/vat-period.ts';

	let { state }: { state: PeriodState } = $props();
	const t = $derived(pageTexts());

	// The same colours as the states of invoices.
	const tone: Record<PeriodState, string> = {
		running: 'draft',
		open: 'open',
		late: 'late',
		filed: 'paid',
		changed: 'late',
		none: ''
	};
</script>

<span class="badge {tone[state]}">{t.vat.states[state]}</span>
