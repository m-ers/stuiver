<script lang="ts">
	import { ArrowDown, ArrowUp } from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { formatDateShort } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { accountName } from '#lib/ledger/accounts.ts';
	import {
		JOURNAL_SORT_KEYS,
		journalQuery,
		journalSortChange,
		type JournalSortKey
	} from '#lib/ledger/journal.ts';
	import { formatMoney, type Cents } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());
	const j = $derived(t.journal);
	const sort = $derived(data.sort);
	const path = $derived(`/year/${data.year}/journal`);
	const label = $derived({ date: j.date, party: j.description, amount: j.amount });

	const money = (amount: Cents) => (amount > 0 ? formatMoney(amount, t.locale) : '');
</script>

<svelte:head>
	<title>{j.title(data.year)} – Stuiver</title>
</svelte:head>

<a class="back" href="/year/{data.year}">{t.year.title(data.year)}</a>

<div class="page-head">
	<h1>{j.title(data.year)}</h1>
	{#if data.bookings.length > 0}
		<a class="button" href="{path}.csv" download data-sveltekit-reload>{j.download}</a>
	{/if}
</div>

{#snippet head(key: JournalSortKey, text: string, column: string)}
	<th
		scope="col"
		class={column}
		aria-sort={sort.key === key
			? sort.direction === 'asc'
				? 'ascending'
				: 'descending'
			: undefined}
	>
		<a
			class={{ sorted: sort.key === key }}
			href={path + journalQuery(journalSortChange(sort, key))}
			title={t.list.sortOn(label[key])}
			data-sveltekit-reset="false"
		>
			{text}
			{#if sort.key === key}
				{#if sort.direction === 'asc'}
					<ArrowUp size={14} aria-label={t.list.ascending} />
				{:else}
					<ArrowDown size={14} aria-label={t.list.descending} />
				{/if}
			{/if}
		</a>
	</th>
{/snippet}

{#if data.bookings.length === 0}
	<p class="muted">{j.none}</p>
{:else}
	<!-- Only a phone needs a field to sort: elsewhere the heads do it. -->
	<div class="list-tools sort">
		<label class="pick">
			<span class="sr">{t.list.sortBy}</span>
			<select
				value={sort.key ?? ''}
				onchange={(event) => {
					const key = event.currentTarget.value as JournalSortKey | '';
					const query = key ? journalQuery(journalSortChange({ ...sort, key: null }, key)) : '';
					void goto(path + query, { replace: true, reset: false });
				}}
			>
				<option value="">{t.list.sortUsual}</option>
				{#each JOURNAL_SORT_KEYS as key (key)}
					<option value={key}>{t.list.sortOn(label[key])}</option>
				{/each}
			</select>
		</label>
	</div>

	<div class="journal">
		<table>
			<thead>
				<tr>
					{@render head('date', j.date, 'date')}
					{@render head('party', j.description, 'what')}
					<th scope="col" class="account">{j.account}</th>
					{@render head('amount', j.debit, 'debit')}
					<th scope="col" class="credit">{j.credit}</th>
				</tr>
			</thead>
			{#each data.bookings as booking, at (at)}
				<tbody>
					{#each booking.lines as line, i (i)}
						<tr>
							{#if i === 0}
								<!-- One cell for all lines of the booking. -->
								<td class="date" rowspan={booking.lines.length}>
									{formatDateShort(booking.date, t.locale)}
								</td>
								<td class="what" rowspan={booking.lines.length}>
									<span class="party">{booking.party}</span>
									<span class="kind muted">{j.types[booking.source.type]} {booking.reference}</span>
								</td>
							{/if}
							<td class="account">{accountName(line.account, t)}</td>
							<td class="debit figures">{money(line.amount)}</td>
							<td class="credit figures">{money(-line.amount)}</td>
						</tr>
					{/each}
				</tbody>
			{/each}
		</table>
	</div>
{/if}

<style>
	.journal {
		container: journal / inline-size;
		background: var(--surface);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
		overflow: hidden;
	}
	table {
		width: 100%;
		border-collapse: collapse;
	}
	th,
	td {
		padding: 4px 16px;
		text-align: left;
		vertical-align: top;
	}
	th {
		padding-block: 8px;
		color: var(--muted);
		font-size: 0.875rem;
		font-weight: 600;
		border-bottom: 1px solid var(--rule);
	}
	th a {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: inherit;
		text-decoration: none;
	}
	th a:hover,
	th a.sorted {
		color: var(--ink);
	}
	.date,
	.debit,
	.credit {
		width: 1%;
		white-space: nowrap;
	}
	.what {
		width: 40%;
		overflow-wrap: anywhere;
	}
	.debit,
	.credit {
		text-align: right;
		min-width: 6.5rem;
	}
	.party {
		display: block;
		font-weight: 650;
	}
	.kind {
		display: block;
	}
	tbody {
		border-top: 1px solid var(--rule);
	}
	tbody tr:first-child td {
		padding-top: 10px;
	}
	tbody tr:last-child td,
	tbody td[rowspan] {
		padding-bottom: 10px;
	}
	@container page (min-width: 46rem) {
		.sort {
			display: none;
		}
	}

	/* On a phone each booking is a block: who and when, then its lines. */
	@container journal (max-width: 43.99rem) {
		table,
		tbody {
			display: block;
		}
		thead {
			display: none;
		}
		tbody {
			padding: 10px 14px;
		}
		tbody:first-of-type {
			border-top: 0;
		}
		tr {
			display: grid;
			grid-template-columns: minmax(0, 1fr) 5.5rem 5.5rem;
			column-gap: 8px;
		}
		td,
		tbody td[rowspan],
		tbody tr:first-child td,
		tbody tr:last-child td {
			padding: 2px 0;
		}
		.debit,
		.credit {
			width: auto;
			min-width: 0;
		}
		.account {
			grid-column: 1;
			grid-row: 2;
			overflow-wrap: anywhere;
		}
		.debit {
			grid-column: 2;
			grid-row: 2;
		}
		.credit {
			grid-column: 3;
			grid-row: 2;
		}
		.date,
		.what {
			grid-row: 1;
			width: auto;
		}
		.what {
			grid-column: 1 / 3;
		}
		.date {
			grid-column: 3;
			text-align: right;
			color: var(--muted);
		}
	}
</style>
