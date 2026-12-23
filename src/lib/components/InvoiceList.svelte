<script lang="ts">
	import { formatDateShort, type IsoDate } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { invoiceState, type InvoiceSummary } from '#lib/invoice.ts';
	import { formatMoney } from '#lib/money.ts';
	import StateBadge from './StateBadge.svelte';

	type Props = {
		invoices: InvoiceSummary[];
		/** Today in the Netherlands: decides whether an unpaid invoice is late. */
		today: IsoDate;
		/** Leave the client's name out where every invoice is of the same client. */
		showClient?: boolean;
	};
	let { invoices, today, showClient = true }: Props = $props();
	const t = $derived(pageTexts());
</script>

<ul class="card rows">
	{#each invoices as invoice (invoice.id)}
		{const number = $derived(invoice.number ?? t.invoices.states.draft)}
		{const date = $derived(formatDateShort(invoice.invoiceDate, t.locale))}
		<li>
			<a href="/invoices/{invoice.id}">
				<span class="what">
					<span class="main">{showClient ? invoice.clientName : number}</span>
					<span class="sub">{showClient ? `${number}, ${date}` : date}</span>
				</span>
				<span class="standing">
					<span class="amount figures">{formatMoney(invoice.total, t.locale)}</span>
					<StateBadge state={invoiceState(invoice, today)} />
				</span>
			</a>
		</li>
	{/each}
</ul>

<style>
	a {
		padding: 12px 0;
	}
	.what,
	.standing {
		display: grid;
		gap: 4px;
	}
	.what {
		min-width: 0;
	}
	.main {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.sub {
		color: var(--muted);
		font-size: 0.9375rem;
		font-weight: 400;
	}
	.standing {
		flex: none;
		justify-items: end;
	}
</style>
