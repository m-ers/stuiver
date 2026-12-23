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
	const c = $derived(t.invoices.columns);
</script>

<!-- With room to spare this is a table with a head; on a phone each invoice is a block of
     two lines. The rows stay links either way. -->
<div class={['list', { own: !showClient }]}>
	<div class="table">
		<div class="head" aria-hidden="true">
			<span class="number">{c.number}</span>
			<span class="client">{c.client}</span>
			<span class="date">{c.date}</span>
			<span class="due">{c.due}</span>
			<span class="state">{c.state}</span>
			<span class="amount">{c.amount}</span>
		</div>
		<ul>
			{#each invoices as invoice (invoice.id)}
				<li>
					<a href="/invoices/{invoice.id}">
						<!-- The number is what an invoice goes by, so it comes first. -->
						<span class="number figures">{invoice.number ?? t.invoices.states.draft}</span>
						<span class="sub">
							{#if showClient}
								<span class="client">{invoice.clientName}</span><span class="comma">,</span>
							{/if}
							<span class="date">{formatDateShort(invoice.invoiceDate, t.locale)}</span>
						</span>
						<span class="due">
							{#if invoice.number && !invoice.isCreditNote}
								{formatDateShort(invoice.dueDate, t.locale)}
							{/if}
						</span>
						<span class="state"><StateBadge state={invoiceState(invoice, today)} /></span>
						<span class="amount figures">{formatMoney(invoice.total, t.locale)}</span>
					</a>
				</li>
			{/each}
		</ul>
	</div>
</div>

<style>
	.list {
		container: list / inline-size;
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
		background: var(--surface);
		overflow: hidden;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li + li {
		border-top: 1px solid var(--rule);
	}
	.head {
		display: none;
	}
	a {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		grid-template-areas:
			'main amount'
			'sub state';
		gap: 4px 16px;
		align-items: center;
		padding: 12px 20px;
		color: var(--ink);
		text-decoration: none;
	}
	a:hover {
		background: color-mix(in srgb, var(--paper) 60%, var(--surface));
	}
	a:focus-visible {
		outline-offset: -2px;
	}
	.number {
		grid-area: main;
		font-weight: 650;
	}
	.sub {
		grid-area: sub;
		color: var(--muted);
		font-size: 0.9375rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.due {
		display: none;
	}
	.state {
		grid-area: state;
		justify-self: end;
	}
	.amount {
		grid-area: amount;
		justify-self: end;
		font-weight: 600;
		white-space: nowrap;
	}

	@container list (min-width: 44rem) {
		.table {
			display: grid;
			grid-template-columns:
				max-content minmax(0, 1fr) max-content max-content minmax(7.5rem, max-content)
				max-content;
			column-gap: 32px;
		}
		.head,
		ul,
		li,
		a {
			display: grid;
			grid-template-columns: subgrid;
			grid-column: 1 / -1;
		}
		.head,
		a {
			padding: 0 20px;
			align-items: center;
		}
		.head {
			min-height: 36px;
			border-bottom: 1px solid var(--rule);
			color: var(--muted);
			font-size: 0.875rem;
			font-weight: 600;
		}
		a {
			grid-template-areas: none;
			/* The same as the table, or the cells would not stand under their heads. */
			gap: 0 32px;
			min-height: var(--row);
		}
		.sub {
			display: contents;
		}
		.number {
			grid-area: auto;
			grid-column: 1;
			grid-row: 1;
		}
		.client {
			grid-column: 2;
			grid-row: 1;
			color: var(--ink);
			font-size: 1.0625rem;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.date {
			grid-column: 3;
			grid-row: 1;
			color: var(--ink);
			font-size: 1.0625rem;
		}
		.due {
			display: block;
			grid-column: 4;
			grid-row: 1;
		}
		.state {
			grid-area: auto;
			grid-column: 5;
			grid-row: 1;
			justify-self: start;
		}
		.amount {
			grid-area: auto;
			grid-column: 6;
			grid-row: 1;
		}
		.head .number,
		.head .client,
		.head .date {
			color: inherit;
			font-size: inherit;
			font-weight: inherit;
		}
		/* The comma only joins client and date while they share a line. */
		.comma {
			display: none;
		}
		.own .head .client {
			visibility: hidden;
		}
	}
</style>
