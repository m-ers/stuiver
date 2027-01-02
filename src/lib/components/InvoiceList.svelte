<script lang="ts">
	import { ArrowDown, ArrowUp } from '@lucide/svelte';
	import { formatDateShort, type IsoDate } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { SortDirection, SortKey } from '#lib/invoice-list.ts';
	import { invoiceState, type InvoiceSummary } from '#lib/invoice.ts';
	import { formatMoney } from '#lib/money.ts';
	import type { Totals } from '#lib/list-period.ts';
	import ListTotals from './ListTotals.svelte';
	import StateBadge from './StateBadge.svelte';

	type Props = {
		invoices: InvoiceSummary[];
		/** Today in the Netherlands: decides whether an unpaid invoice is late. */
		today: IsoDate;
		/** Leave the client's name out where every invoice is of the same client. */
		showClient?: boolean;
		/** What the invoices add up to, shown under the list. */
		totals?: Totals;
		/** Makes the heads of the columns sort the list: what it is sorted by, and where a
		    click on a head leads. */
		sort?: { key: SortKey | null; direction: SortDirection; href: (key: SortKey) => string };
	};
	let { invoices, today, showClient = true, sort, totals }: Props = $props();
	const t = $derived(pageTexts());
	const c = $derived(t.invoices.columns);
	/** The class of each column, shared by its head and its cells. */
	const heads: Record<SortKey, string> = {
		number: 'number',
		client: 'client',
		date: 'date',
		due: 'due',
		amount: 'amount'
	};
</script>

<!-- With room to spare this is a table with a head; on a phone each invoice is a block of
     two lines. The rows stay links either way. -->
<div class={['list', { own: !showClient }]}>
	<div class="table">
		{#snippet head(key: SortKey)}
			{#if sort}
				<a
					class={[heads[key], { sorted: sort.key === key }]}
					href={sort.href(key)}
					title={t.list.sortOn(c[key])}
					data-sveltekit-reset="false"
				>
					{c[key]}
					{#if sort.key === key}
						{#if sort.direction === 'asc'}
							<ArrowUp size={14} aria-label={t.list.ascending} />
						{:else}
							<ArrowDown size={14} aria-label={t.list.descending} />
						{/if}
					{/if}
				</a>
			{:else}
				<span class={heads[key]}>{c[key]}</span>
			{/if}
		{/snippet}
		<!-- The rows name their own parts, so the head is only read out where it sorts. -->
		<div class="head" aria-hidden={sort ? undefined : 'true'}>
			{@render head('number')}
			{@render head('client')}
			{@render head('date')}
			{@render head('due')}
			<span class="state">{c.state}</span>
			{@render head('amount')}
		</div>
		<ul>
			{#each invoices as invoice (invoice.id)}
				{const state = $derived(invoiceState(invoice, today))}
				<li>
					<a
						href="/invoices/{invoice.id}"
						class={{ settled: !['draft', 'open', 'late', 'refund'].includes(state) }}
					>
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
						<span class="state"><StateBadge {state} /></span>
						<span class="amount figures">{formatMoney(invoice.total, t.locale)}</span>
					</a>
				</li>
			{/each}
		</ul>
	</div>
	{#if totals}
		<ListTotals {totals} label={t.invoices.count(totals.count)} />
	{/if}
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
	li a {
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
	li a:hover {
		background: color-mix(in srgb, var(--paper) 60%, var(--surface));
	}
	li a:focus-visible {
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
	/* What is settled steps back: the eye goes to what still has to come in. */
	.settled .amount {
		font-weight: 400;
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
		li a {
			display: grid;
			grid-template-columns: subgrid;
			grid-column: 1 / -1;
		}
		.head,
		li a {
			padding: 0 20px;
			align-items: center;
		}
		.head {
			min-height: 36px;
			border-bottom: 1px solid var(--rule);
			color: var(--muted);
			font-size: 0.875rem;
			font-weight: 500;
		}
		li a {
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
			font-size: 1.0625rem;
		}
		.due {
			display: block;
			grid-column: 4;
			grid-row: 1;
			color: var(--muted);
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
		.head .due,
		.head .amount,
		.head .date {
			color: inherit;
			font-size: inherit;
			font-weight: inherit;
		}
		.head a {
			display: inline-flex;
			align-items: center;
			gap: 4px;
			align-self: stretch;
			color: inherit;
			text-decoration: none;
		}
		.head a:hover,
		.head a.sorted {
			color: var(--ink);
		}
		.head a.amount {
			justify-content: flex-end;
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
