<script lang="ts">
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { Totals } from '#lib/list-period.ts';
	import { formatMoney } from '#lib/money.ts';

	/* The line under a list with what it shows added up. */
	let { totals, label }: { totals: Totals; label: string } = $props();
	const t = $derived(pageTexts());
</script>

<div class="totals">
	<span class="count">{label}</span>
	<dl>
		<div>
			<dt>{t.list.net}</dt>
			<dd class="figures">{formatMoney(totals.net, t.locale)}</dd>
		</div>
		<div class="gross">
			<dt>{t.list.gross}</dt>
			<dd class="figures">{formatMoney(totals.total, t.locale)}</dd>
		</div>
	</dl>
</div>

<style>
	.totals {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 4px 16px;
		min-height: var(--row);
		padding: 10px 20px;
		border-top: 1px solid var(--rule);
		background: color-mix(in srgb, var(--paper) 60%, var(--surface));
	}
	.count,
	dt {
		color: var(--muted);
	}
	dl {
		display: grid;
		margin-left: auto;
	}
	dl div {
		display: flex;
		justify-content: flex-end;
		gap: 12px;
		white-space: nowrap;
	}
	dd {
		min-width: 6.5rem;
		text-align: right;
	}
	.gross dd {
		font-weight: 650;
	}
	@media (min-width: 600px) {
		dl {
			display: flex;
			gap: 32px;
		}
		dd {
			min-width: 0;
		}
	}
</style>
