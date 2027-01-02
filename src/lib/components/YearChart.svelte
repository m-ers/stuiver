<script lang="ts">
	import { chartTop } from '#lib/chart-scale.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { MonthAmounts } from '#lib/ledger/year.ts';
	import { formatMoney } from '#lib/money.ts';

	type Props = {
		/** Turnover and costs per month of the year, January first. */
		months: MonthAmounts[];
		year: number;
		/** The months that are looked at, January being 0; the others stand back. */
		selected: { first: number; end: number };
	};
	let { months, year, selected }: Props = $props();
	const t = $derived(pageTexts());

	const top = $derived(chartTop(Math.max(0, ...months.flatMap((m) => [m.revenue, m.expenses]))));
	// A month below zero, after a credit note, draws no bar; its amount is in its name.
	const height = (amount: number) => `${(Math.max(0, amount) / top) * 100}%`;

	const name = (month: number, length: 'short' | 'long') =>
		new Intl.DateTimeFormat(t.locale, { month: length, timeZone: 'UTC' }).format(
			new Date(Date.UTC(year, month, 1))
		);
	const describe = (month: MonthAmounts, i: number) =>
		t.overview.monthAmounts(
			name(i, 'long'),
			formatMoney(month.revenue, t.locale),
			formatMoney(month.expenses, t.locale)
		);
</script>

<!-- Each month leads to that month alone. -->
<figure>
	<figcaption aria-hidden="true">
		<span class="key revenue">{t.overview.turnover}</span>
		<span class="key expenses">{t.overview.costs}</span>
		<span class="top figures">{formatMoney(top, t.locale).replace(/,00$/, '')}</span>
	</figcaption>
	<div class="plot">
		{#each months as month, i (i)}
			<a
				class={{ month: true, aside: i < selected.first || i >= selected.end }}
				href="/?period={year}-m{i + 1}"
				aria-label={describe(month, i)}
				title={describe(month, i)}
				data-sveltekit-reset="false"
			>
				<span class="bars">
					<span class="revenue" style:height={height(month.revenue)}></span>
					<span class="expenses" style:height={height(month.expenses)}></span>
				</span>
				<span class="name">{name(i, 'short').replace('.', '')}</span>
			</a>
		{/each}
	</div>
</figure>

<style>
	figure {
		--turnover: var(--chart-turnover, #08a674);
		--costs: var(--chart-costs, #4a63b8);
		margin: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-content: end;
		gap: 6px;
	}
	figcaption {
		display: flex;
		gap: 16px;
		font-size: 0.875rem;
		color: var(--muted);
	}
	.key::before {
		content: '';
		display: inline-block;
		width: 10px;
		height: 10px;
		margin-right: 6px;
		border-radius: 2px;
		background: var(--turnover);
	}
	.key.expenses::before {
		background: var(--costs);
	}
	/* What the line at the top of the bars stands for. */
	.top {
		margin-left: auto;
	}
	.plot {
		display: grid;
		grid-template-columns: repeat(12, minmax(0, 1fr));
	}
	.month {
		display: grid;
		gap: 4px;
		text-align: center;
		text-decoration: none;
		color: var(--muted);
	}
	.month:hover {
		background: var(--paper);
	}
	.bars {
		display: flex;
		align-items: flex-end;
		justify-content: center;
		gap: 2px;
		height: 130px;
		border-block: 1px solid var(--rule);
	}
	.bars span {
		width: min(38%, 18px);
		border-radius: 4px 4px 0 0;
		background: var(--turnover);
	}
	.bars .expenses {
		background: var(--costs);
	}
	.aside .bars span {
		opacity: 0.3;
	}
	.name {
		font-size: 0.75rem;
	}
	.month:not(.aside) .name {
		color: var(--ink);
		font-weight: 600;
	}
</style>
