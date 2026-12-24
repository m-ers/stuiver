<script lang="ts">
	import Notice from '#lib/components/Notice.svelte';
	import OverQuestion from '#lib/components/OverQuestion.svelte';
	import { formatDate } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatAmountInput, formatMoney, parseMoney } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());
	const money = (cents: number) => formatMoney(cents, t.locale);
	const total = $derived(Math.abs(data.amount));

	type Row = (typeof data.rows)[number];
	/** The ticked rows with what is typed for each. */
	let picked = $derived<Record<string, string>>({ ...(form?.sent ?? data.suggested) });
	let question = $derived(form?.question ?? null);

	const valueOf = (row: Row) =>
		row.date ? row.amount : Math.max(0, parseMoney(picked[row.key] ?? '') ?? 0);
	const left = $derived(
		data.rows.reduce((rest, row) => (row.key in picked ? rest - valueOf(row) : rest), total)
	);

	function tick(row: Row, on: boolean) {
		const { [row.key]: _, ...rest } = picked;
		// What is open, or less when less is left to divide.
		const fill = left > 0 ? Math.min(row.amount, left) : row.amount;
		picked = on ? { ...rest, [row.key]: formatAmountInput(fill, t.locale) } : rest;
	}
</script>

<svelte:head>
	<title>{t.bank.splitTitle} – Stuiver</title>
</svelte:head>

<a class="back" href="/bank/{data.id}">{t.bank.line}</a>
<header>
	<h1>{t.bank.splitTitle}</h1>
	<p>
		<span class="figures strong">{money(total)}</span>
		{#if data.name}· {data.name}{/if}
	</p>
	{#if data.description}<p class="muted">{data.description}</p>{/if}
</header>

{#if form?.error}
	<Notice kind="serious"><p>{form.error}</p></Notice>
{/if}

<form id="split" method="POST" novalidate>
	<p class="muted">{t.bank.splitExplained}</p>
	<ul class="card">
		{#each data.rows as row (row.key)}
			<li>
				<label class="which">
					<input
						type="checkbox"
						name="part"
						value={row.key}
						checked={row.key in picked}
						onchange={(event) => tick(row, event.currentTarget.checked)}
					/>
					<span>
						<span class="strong">{row.number} · {row.clientName}</span>
						<span class="muted small">
							{row.date
								? `${t.bank.recordedPayment(formatDate(row.date, t.locale))}: ${money(row.amount)}`
								: data.amount > 0
									? t.bank.openInvoice(money(row.amount))
									: t.bank.owedInvoice(money(row.amount))}
						</span>
					</span>
				</label>
				{#if !row.date}
					<label class="typed">
						<span class="muted small" aria-hidden="true">{t.bank.partAmount}</span>
						<input
							class="figures"
							name="amount:{row.key}"
							aria-label={t.bank.partAmountLabel(row.number)}
							inputmode="decimal"
							autocomplete="off"
							value={picked[row.key] ?? ''}
							oninput={(event) => (picked = { ...picked, [row.key]: event.currentTarget.value })}
						/>
					</label>
				{/if}
			</li>
		{/each}
	</ul>
	<p class={['left figures', { over: left < 0 }]} aria-live="polite">
		{left < 0 ? t.bank.tooMuch(money(-left)) : t.bank.left(money(left))}
	</p>
	<div class="row">
		<button class="button">{t.bank.book}</button>
		<a class="button quiet" href="/bank/{data.id}">{t.cancel}</a>
	</div>
</form>

{#if question}
	<OverQuestion over={question.over} onclose={() => (question = null)}>
		<button type="button" class="button quiet" onclick={() => (question = null)}>{t.cancel}</button>
		<button class="button caution" form="split" name="over" value={question.confirm}>
			{t.bank.bookAnyway}
		</button>
	</OverQuestion>
{/if}

<style>
	header {
		display: grid;
		gap: 4px;
		overflow-wrap: anywhere;
	}
	form {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 14px;
		max-width: 44rem;
	}
	ul {
		list-style: none;
		margin: 0;
		padding-top: 0;
		padding-bottom: 0;
	}
	li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 16px;
		padding: 12px 0;
	}
	li + li {
		border-top: 1px solid var(--rule);
	}
	.which {
		flex: 1 1 14rem;
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: var(--tap);
		min-width: 0;
		overflow-wrap: anywhere;
		cursor: pointer;
	}
	.which input {
		flex: none;
		width: 22px;
		height: 22px;
		accent-color: var(--action);
	}
	.which > span {
		display: grid;
	}
	/* Under the invoice on a phone, in line with its text. */
	.typed {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-left: 34px;
	}
	li:not(:has(input[type='checkbox']:checked)) .typed {
		display: none;
	}
	.typed input {
		width: 9rem;
		min-height: var(--tap);
		padding: 0 12px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		text-align: right;
	}
	.strong,
	.left {
		font-weight: 600;
	}
	.small {
		font-size: 0.9375rem;
	}
	.over {
		color: var(--warn);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}
</style>
