<script lang="ts">
	import { Undo2 } from '@lucide/svelte';
	import Notice from '#lib/components/Notice.svelte';
	import OverQuestion from '#lib/components/OverQuestion.svelte';
	import Question from '#lib/components/Question.svelte';
	import { accountLabel } from '#lib/bank/account.ts';
	import { formatDate } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import { parsePeriod, periodKey } from '#lib/vat-period.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());
	const money = (cents: number) => formatMoney(cents, t.locale);
	const day = (date: string) => formatDate(date, t.locale);
	const line = $derived(data.line);
	const incoming = $derived(line.amount > 0);
	const found = $derived(data.suggestions);
	const label = (account: { name: string; iban: string }) => accountLabel(account, t.bank.account);
	const transferText = (other: { name: string; iban: string }) =>
		(incoming ? t.bank.transferFrom : t.bank.transferTo)(label(other));
	const own = $derived(data.accounts.find((one) => one.iban === line.iban));
	/** The invoices that are not suggested already. */
	const others = $derived(
		found?.otherInvoices.filter(
			(one) =>
				!found.invoices.some((match) => match.invoiceId === one.invoiceId && !match.paymentId)
		) ?? []
	);

	/** The rows that can be divided over: invoices and payments entered by hand. */
	const divisible = $derived(found ? found.otherInvoices.length + found.recorded.length : 0);
	const listed = (items: string[]) => new Intl.ListFormat(t.locale).format([...new Set(items)]);
	let question = $derived(form?.question ?? null);
	let asking = $state(false);
	const made = $derived(line.payments.filter((payment) => payment.made).length);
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
	{#if data.accounts.length > 1 && own}
		<p>
			<span class="muted">{t.bank.account}</span><br />{own.name
				? `${own.name} (${line.iban})`
				: line.iban}
		</p>
	{/if}
	{#if line.counterIban}
		<p><span class="muted">{t.bank.counterIban}</span><br />{line.counterIban}</p>
	{/if}
</div>

{#if line.kind}
	<div class="card done">
		<div class="what">
			{#if line.kind === 'payment'}
				{#each line.payments as payment (payment.paymentId)}
					<span class="part">
						<a href="/invoices/{payment.invoiceId}">
							{(incoming ? t.bank.booked.payment : t.bank.booked.refund)(
								payment.number,
								payment.clientName
							)}
						</a>
						{#if line.payments.length > 1}
							<span class="figures">{money(Math.abs(payment.amount))}</span>
						{/if}
					</span>
				{/each}
			{:else if line.kind === 'cost'}
				<a href="/costs/{line.cost!.id}">{t.bank.booked.cost(line.cost!.supplier)}</a>
			{:else if line.kind === 'transfer'}
				{transferText(data.accounts.find((one) => one.id === line.transferAccountId)!)}
			{:else if line.vatPeriod}
				<a href="/vat/{line.vatPeriod}">
					{t.bank.booked.vat(t.vat.periodName(parsePeriod(line.vatPeriod)!))}
				</a>
			{:else if line.kind === 'vat'}
				{incoming ? t.bank.vatReceived : t.bank.vatPaid}
			{:else if line.kind === 'private'}
				{incoming ? t.bank.deposit : t.bank.withdrawal}
			{:else}
				{t.bank.booked.ignore}
			{/if}
		</div>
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
			<form method="POST" action="/bank/{line.id}?/undo">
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
			{#if line.kind === 'cost'}
				<p>{t.bank.undoRemovesCost}</p>
			{:else}
				<p>{made > 1 ? t.bank.undoRemovesPayments : t.bank.undoRemovesPayment}</p>
				{#if made < line.payments.length}<p>{t.bank.undoKeepsEarlier}</p>{/if}
			{/if}
			{#if line.cost?.hasReceipt}<p>{t.costs.deleteWithReceipt}</p>{/if}
			<form class="answers" method="POST" action="/bank/{line.id}?/undo">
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
	<form class="choices" id="decide" method="POST" action="?/decide">
		{#if found.transfer}
			<section class="card">
				<h3>{t.bank.transfer}</h3>
				<ul>
					<li>
						<div>
							<p class="strong">{transferText(found.transfer)}</p>
							<p class="muted small">{t.bank.transferExplained}</p>
						</div>
						<button class="button" name="choice" value="transfer:{found.transfer.id}">
							{t.bank.bookTransfer}
						</button>
					</li>
				</ul>
			</section>
		{/if}

		{#if found.combination}
			<section class="card">
				<h3>{incoming ? t.bank.severalInvoices : t.bank.severalRefunds}</h3>
				<ul class="sums">
					{#each found.combination as one (`${one.invoiceId}-${one.paymentId}`)}
						<li>
							<div>
								<p class="strong">{one.number} · {one.clientName}</p>
								{#if one.paymentId}
									<p class="muted small">{t.bank.recordedPayment(day(one.date))}</p>
								{/if}
							</div>
							<span class="figures">{money(Math.abs(one.amount))}</span>
						</li>
					{/each}
				</ul>
				<p class="muted small">{t.bank.together(money(Math.abs(line.amount)))}</p>
				<div class="row">
					<button class="button" name="choice" value={data.combinationValue}>
						{t.bank.bookParts}
					</button>
					<a class="button quiet" href="/bank/{line.id}/split">{t.bank.splitDifferently}</a>
				</div>
			</section>
		{/if}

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
							{const choice = $derived(
								match.paymentId ? `recorded:${match.paymentId}` : `invoice:${match.invoiceId}`
							)}
							<button
								class={['button', { quiet: choice !== data.proposed }]}
								name="choice"
								value={choice}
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

		{#if found.returns.length > 0}
			<section class="card">
				<h3>{t.vat.title}</h3>
				<ul>
					{#each found.returns as one (periodKey(one))}
						{const choice = $derived(`vat:${periodKey(one)}`)}
						<li>
							<p class="strong">{t.bank.booked.vat(t.vat.periodName(one))}</p>
							<button
								class={['button', { quiet: choice !== data.proposed }]}
								name="choice"
								value={choice}
							>
								{incoming ? t.vat.markReceived : t.vat.markPaid}
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#snippet costs(list: typeof found.costs)}
			<ul>
				{#each list as cost (cost.costId)}
					{const choice = $derived(`cost:${cost.costId}`)}
					<li>
						<div>
							<p class="strong">{cost.supplier}</p>
							<p class="muted small">
								{day(cost.date)}{cost.description ? ` · ${cost.description}` : ''}
							</p>
						</div>
						<button
							class={['button', { quiet: choice !== data.proposed }]}
							name="choice"
							value={choice}
						>
							{t.bank.linkCost}
						</button>
					</li>
				{/each}
			</ul>
		{/snippet}
		{#if found.costs.length > 0}
			<section class="card">
				<h3>{incoming ? t.bank.existingCredit : t.bank.existingCost}</h3>
				{@render costs(found.costs)}
			</section>
		{/if}
		{#if found.otherCosts.length > 0}
			<details class="card">
				<summary>{t.bank.otherCosts(found.otherCosts.length)}</summary>
				{@render costs(found.otherCosts)}
			</details>
		{/if}

		{#if !found.combination && divisible > 1}
			<div class="buttons">
				<a class="button quiet" href="/bank/{line.id}/split">{t.bank.split}</a>
			</div>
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
			<a class="button quiet" href="/bank/{line.id}/transfer">{t.bank.ownAccount}</a>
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
	{#if question}
		<OverQuestion over={question.over} onclose={() => (question = null)}>
			<input type="hidden" name="over" value={question.confirm} form="decide" />
			{#if question.invoice}
				<input type="hidden" name="invoice" value={question.invoice} form="decide" />
			{/if}
			{#if divisible > 1}
				<a class="button quiet instead" href="/bank/{line.id}/split">{t.bank.splitDifferently}</a>
			{/if}
			<button type="button" class="button quiet" onclick={() => (question = null)}>
				{t.cancel}
			</button>
			<button class="button caution" form="decide" name="choice" value={question.choice}>
				{t.bank.bookAnyway}
			</button>
		</OverQuestion>
	{/if}
{/if}

<style>
	header,
	.facts {
		display: grid;
		gap: 6px;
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
		display: grid;
		gap: 4px;
		min-width: 0;
		font-weight: 600;
	}
	.part {
		display: flex;
		flex-wrap: wrap;
		gap: 0 12px;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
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
	/* The amount stays beside the invoice, also on a phone. */
	.sums li {
		flex-wrap: nowrap;
	}
	.sums li > div {
		flex-basis: 0;
	}
	li + li {
		border-top: 1px solid var(--rule);
	}
	li > div {
		flex: 1 1 14rem;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	details {
		padding-block: 0;
	}
	summary {
		padding: 12px 0;
		font-weight: 600;
		cursor: pointer;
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
