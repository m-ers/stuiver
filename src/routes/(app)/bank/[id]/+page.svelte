<script lang="ts">
	import { Undo2 } from '@lucide/svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Question from '#lib/components/Question.svelte';
	import { formatDate } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());
	const money = (cents: number) => formatMoney(cents, t.locale);
	const day = (date: string) => formatDate(date, t.locale);
	const line = $derived(data.line);
	const incoming = $derived(line.amount > 0);
	const found = $derived(data.suggestions);
	/** The invoices that are not suggested already. */
	const others = $derived(
		found?.otherInvoices.filter(
			(one) =>
				!found.invoices.some((match) => match.invoiceId === one.invoiceId && !match.paymentId)
		) ?? []
	);

	let asking = $state(false);
	/** Whether undoing removes something: then the question comes first. */
	const removes = $derived(line.made);
</script>

<svelte:head>
	<title>{t.bank.line} – Stuiver</title>
</svelte:head>

<a class="back" href={line.kind ? '/bank?show=done' : '/bank'}>{t.bank.title}</a>
<header>
	<h1>{line.name || t.bank.noName}</h1>
	<p class="muted">{incoming ? t.bank.received : t.bank.paid} · {day(line.date)}</p>
</header>

{#if form?.error}
	<Notice kind="serious"><p>{form.error}</p></Notice>
{/if}

<div class="card facts">
	<p class={['amount figures', { incoming }]}>{incoming ? '+ ' : ''}{money(line.amount)}</p>
	{#if line.description}
		<p><span class="muted">{t.bank.description}</span><br />{line.description}</p>
	{/if}
	{#if line.counterIban}
		<p><span class="muted">{t.bank.counterIban}</span><br />{line.counterIban}</p>
	{/if}
</div>

{#if line.kind}
	<div class="card done">
		<p class="what">
			{#if line.kind === 'payment'}
				<a href="/invoices/{line.invoice!.id}">
					{(incoming ? t.bank.booked.payment : t.bank.booked.refund)(
						line.invoice!.number,
						line.invoice!.clientName
					)}
				</a>
			{:else if line.kind === 'cost'}
				<a href="/costs/{line.cost!.id}">{t.bank.booked.cost(line.cost!.supplier)}</a>
			{:else if line.kind === 'vat'}
				{incoming ? t.bank.vatReceived : t.bank.vatPaid}
			{:else if line.kind === 'private'}
				{incoming ? t.bank.deposit : t.bank.withdrawal}
			{:else}
				{t.bank.booked.ignore}
			{/if}
		</p>
		{#if removes}
			<button
				type="button"
				class="button quiet"
				aria-haspopup="dialog"
				onclick={() => (asking = true)}
			>
				<Undo2 size={20} aria-hidden="true" />
				{t.bank.undo}
			</button>
		{:else}
			<form method="POST" action="?/undo">
				<input type="hidden" name="seen" value={line.decidedAt} />
				<button class="button quiet">
					<Undo2 size={20} aria-hidden="true" />
					{t.bank.undo}
				</button>
			</form>
		{/if}
	</div>
	{#if asking}
		<Question tone="serious" title={t.bank.undo} onclose={() => (asking = false)}>
			<p>{t.bank.undoQuestion}</p>
			<p>{line.kind === 'cost' ? t.bank.undoRemovesCost : t.bank.undoRemovesPayment}</p>
			{#if line.cost?.hasReceipt}<p>{t.costs.deleteWithReceipt}</p>{/if}
			<form class="answers" method="POST" action="?/undo">
				<input type="hidden" name="seen" value={line.decidedAt} />
				<button type="button" class="button quiet" onclick={() => (asking = false)}>
					{t.cancel}
				</button>
				<button class="button danger sure">{t.bank.undoConfirm}</button>
			</form>
		</Question>
	{/if}
{:else if found}
	<h2>{t.bank.whatIsIt}</h2>
	<form class="choices" method="POST" action="?/decide">
		{#if found.invoices.length > 0}
			<section class="card">
				<h3>{incoming ? t.bank.invoicePayment : t.bank.clientRefund}</h3>
				<ul>
					{#each found.invoices as match (`${match.invoiceId}-${match.paymentId}`)}
						<li>
							<div>
								<p class="strong">{match.number} · {match.clientName}</p>
								<p class="muted small">
									{match.paymentId
										? t.bank.recordedPayment(day(match.date))
										: incoming
											? t.bank.openInvoice(money(match.amount))
											: t.bank.owedInvoice(money(-match.amount))}
								</p>
								{#if match.reasons.length > 0}
									<p class="muted small">
										{t.bank.matchOn(
											new Intl.ListFormat(t.locale).format(
												match.reasons.map((reason) => t.bank.reasons[reason])
											)
										)}
									</p>
								{/if}
							</div>
							<button
								class="button"
								name="choice"
								value={match.paymentId
									? `recorded:${match.paymentId}`
									: `invoice:${match.invoiceId}`}
							>
								{match.paymentId
									? t.bank.linkRecorded
									: incoming
										? t.bank.bookPayment
										: t.bank.bookRefund}
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if found.costs.length > 0}
			<section class="card">
				<h3>{incoming ? t.bank.existingCredit : t.bank.existingCost}</h3>
				<ul>
					{#each found.costs as cost (cost.costId)}
						<li>
							<div>
								<p class="strong">{cost.supplier}</p>
								<p class="muted small">
									{day(cost.date)}{cost.description ? ` · ${cost.description}` : ''}
								</p>
							</div>
							<button class="button" name="choice" value="cost:{cost.costId}">
								{t.bank.linkCost}
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<div class="buttons">
			<a class="button quiet" href="/bank/{line.id}/cost">
				{incoming ? t.bank.supplierRefund : t.bank.newCost}
			</a>
			<button class="button quiet" name="choice" value="vat">
				{incoming ? t.bank.vatReceived : t.bank.vatPaid}
			</button>
			<button class="button quiet" name="choice" value="private">
				{incoming ? t.bank.deposit : t.bank.withdrawal}
			</button>
			<button class="button quiet" name="choice" value="ignore">{t.bank.ignore}</button>
		</div>
		<p class="muted small">{t.bank.ignoreExplained}</p>

		{#if others.length > 0}
			<div class="other">
				<label for="other-invoice">
					{incoming ? t.bank.otherInvoice : t.bank.clientRefund}
				</label>
				<select id="other-invoice" name="invoice">
					<option value="">{t.bank.chooseInvoice}</option>
					{#each others as one (one.invoiceId)}
						<option value={one.invoiceId}>
							{one.number} · {one.clientName} · {money(Math.abs(one.amount))}
						</option>
					{/each}
				</select>
				<button class="button quiet" name="choice" value="other">
					{incoming ? t.bank.bookPayment : t.bank.bookRefund}
				</button>
			</div>
		{/if}
	</form>
{/if}

<style>
	header,
	.facts {
		display: grid;
		gap: 6px;
	}
	.facts,
	.done,
	.choices,
	h2 {
		max-width: 44rem;
	}
	.facts {
		gap: 10px;
		overflow-wrap: anywhere;
	}
	.amount {
		font-size: 1.5rem;
		font-weight: 700;
	}
	.incoming {
		color: var(--good);
	}
	.done {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.what {
		font-weight: 600;
	}
	.choices {
		display: grid;
		/* A long option in a select must not widen the page on a phone. */
		grid-template-columns: minmax(0, 1fr);
		gap: 16px;
	}
	section {
		display: grid;
		gap: 4px;
	}
	h3 {
		margin: 0;
		font-size: 1rem;
		font-weight: 650;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 16px;
		padding: 10px 0;
	}
	li + li {
		border-top: 1px solid var(--rule);
	}
	li > div {
		flex: 1 1 14rem;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.strong,
	label {
		font-weight: 600;
	}
	.small {
		font-size: 0.9375rem;
	}
	/* Equal choices: none of them is the main one. Under each other on a phone. */
	.buttons {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	@container page (min-width: 40rem) {
		.buttons {
			flex-direction: row;
			flex-wrap: wrap;
		}
	}
	.other {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		align-items: center;
	}
	.other label {
		flex-basis: 100%;
	}
	.other select {
		flex: 1 1 16rem;
		min-width: 0;
		min-height: var(--tap);
		padding: 0 12px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
	}
</style>
