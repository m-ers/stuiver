<script lang="ts">
	import { enhance } from '$app/forms';
	import { Copy, FileCheck, FileText, Pencil, Trash2, Undo2 } from '@lucide/svelte';
	import DateField from '#lib/components/DateField.svelte';
	import Field from '#lib/components/Field.svelte';
	import InvoicePaper from '#lib/components/InvoicePaper.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import OverQuestion from '#lib/components/OverQuestion.svelte';
	import Question from '#lib/components/Question.svelte';
	import SharePdf from '#lib/components/SharePdf.svelte';
	import StateBadge from '#lib/components/StateBadge.svelte';
	import { formatDate, formatDateShort } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import type { Payment } from '#lib/invoice.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());
	const date = (value: string) => formatDate(value, t.locale);

	const title = $derived(
		data.number === null
			? data.isCreditNote
				? t.invoices.creditDraftTitle
				: t.invoices.draftTitle
			: data.isCreditNote
				? t.invoices.creditTitle(data.number)
				: t.invoices.invoiceTitle(data.number)
	);
	const pdfHref = $derived(`/invoices/${data.id}/pdf`);

	let busy = $state(false);
	// What is asked in a pop-up before it happens: changing an invoice that has its number,
	// and removing.
	let asking = $state<'change' | 'remove' | null>(null);
	// The payment that is asked about before it is removed.
	let removing = $state<Payment | null>(null);
	const money = (cents: number) => formatMoney(cents, t.locale);
	/** Which way the money of the payment form at the top of the card goes. */
	const direction = $derived(data.owedBack > 0 ? 'refund' : 'received');
	const removeLabel = $derived(
		data.draft
			? t.invoices.deleteDraft
			: data.isCreditNote
				? t.invoices.deleteCredit
				: t.invoices.deleteInvoice
	);
	// What goes next to the invoice: none of it exists for a fresh draft.
	const hasAside = $derived(
		data.creditFor !== null || (!data.draft && !data.isCreditNote) || data.earlier.length > 0
	);
	const ready = $derived(data.draft !== undefined && data.draft.blockers.length === 0);

	const justIssued = $derived(data.done === 'issued');

	let question = $derived(form?.question ?? null);

	const submitting = () => {
		busy = true;
		return async ({ update }: { update: () => Promise<void> }) => {
			await update();
			busy = false;
			removing = null;
		};
	};
</script>

<svelte:head>
	<title>{title} – Stuiver</title>
</svelte:head>

<a class="back" href="/invoices">{t.invoices.title}</a>
<header>
	<div class="page-head">
		<div class="beside">
			<h1>{title}</h1>
			<!-- A draft is called one already. -->
			{#if !data.draft}<StateBadge state={data.state} />{/if}
		</div>
		{#if ready}
			<form class="issue" method="POST" action="?/issue" {@attach enhance(submitting)}>
				<input type="hidden" name="revision" value={data.revision} />
				<input type="hidden" name="said" value={data.draft?.said} />
				<button class="button" disabled={busy}>
					<FileCheck size={20} aria-hidden="true" />
					{data.isCreditNote ? t.invoices.issueCredit : t.invoices.issue}
				</button>
			</form>
		{/if}
	</div>
	<p><a href="/contacts/{data.client.id}">{data.client.name}</a></p>
</header>

{#if data.draft && data.creditFor}
	<!-- A credit note is made for you: say what it does and what is still to do. -->
	<p class="muted explained">{t.invoices.creditDraftExplained}</p>
{/if}
{#if data.done === 'issued' && data.number}
	<Notice kind="good">
		<p>
			{data.isCreditNote ? t.invoices.creditIssued(data.number) : t.invoices.issued(data.number)}
		</p>
	</Notice>
{:else if data.done === 'credit-removed' && !data.creditedBy}
	<Notice kind="good"><p>{t.invoices.creditRemoved}</p></Notice>
{:else if data.done === 'copied' && data.draft}
	<Notice kind="good">
		<p>
			{t.invoices.copied}
			{data.copiedPeriods ? t.invoices.copiedPeriods[data.copiedPeriods] : ''}
		</p>
	</Notice>
{:else if data.done === 'changed'}
	<Notice kind="good"><p>{t.invoices.changed}</p></Notice>
{:else if data.done === 'payments-changed'}
	<Notice kind="warn"><p>{t.invoices.paymentsChanged}</p></Notice>
{:else if data.done === 'stale' && data.draft}
	<Notice kind="warn"><p>{t.invoices.changedBeforeIssue}</p></Notice>
{:else if data.done === 'unsaid' && data.draft}
	<Notice kind="warn"><p>{t.invoices.notIssuedYet}</p></Notice>
{/if}
<!-- Said where it can still be thought over: on a draft, and in the question before an
     invoice is changed or removed. After that once more, as what there is to do next. -->
{#if data.filed && data.draft}
	<Notice kind="warn"><p>{t.invoices.filedBefore}</p></Notice>
{:else if data.filed && (data.done === 'issued' || data.done === 'changed')}
	<Notice kind="warn"><p>{t.vat.filedWarning}</p></Notice>
{/if}
{#if data.unprintable.length > 0}
	<Notice kind="warn"><p>{t.invoices.unprintable(data.unprintable.join(' '))}</p></Notice>
{/if}
{#if form?.creditError}
	<Notice kind="serious"><p>{form.creditError}</p></Notice>
{/if}
{#if form?.linkError}
	<Notice kind="serious"><p>{form.linkError}</p></Notice>
{/if}
{#if form?.copyError}
	<Notice kind="serious"><p>{form.copyError}</p></Notice>
{/if}
{#if form?.dateError}
	<Notice kind="serious"><p>{form.dateError}</p></Notice>
{/if}

{#snippet paymentForm(way: 'received' | 'refund', suggested: string)}
	{const sent = $derived(form?.direction === way ? form : undefined)}
	<!-- Made anew after each change, so that it starts from what is open now. -->
	{#key `${data.seen}/${suggested}`}
		<form
			id="pay-{way}"
			class="pay"
			method="POST"
			action="?/pay"
			novalidate
			{@attach enhance(submitting)}
		>
			<input type="hidden" name="direction" value={way} />
			<input type="hidden" name="seen" value={data.seen} />
			<DateField
				label={way === 'refund' ? t.invoices.refundedOn : t.invoices.paidOn}
				name="paidOn"
				value={sent?.paidOn ?? data.today}
				max={data.today}
				error={sent?.paidOnError}
				width="short"
				required
			/>
			<Field
				label={t.invoices.paymentAmount}
				name="amount"
				value={sent?.amount ?? suggested}
				error={sent?.amountError}
				inputmode="decimal"
				autocomplete="off"
				width="short"
				required
			/>
			<button class={['button', { quiet: data.onBank.length > 0 }]} disabled={busy}>
				{way === 'refund' ? t.invoices.saveRefund : t.invoices.savePayment}
			</button>
		</form>
	{/key}
{/snippet}

{#if data.draft && data.draft.blockers.length > 0}
	<section class="card blocked">
		<h2>{t.invoices.notReady}</h2>
		<ul>
			{#each data.draft.blockers as blocker, index (index)}
				<li>
					{blocker.text}
					{#if blocker.link}<a href={blocker.link.href}>{blocker.link.label}</a>{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}
{#if ready && data.draft?.korWarning}
	<Notice kind="warn">
		<p>{data.draft.korWarning}</p>
		<p><a href="/settings/vat?back=/invoices/{data.id}">{t.invoices.changeVatScheme}</a></p>
	</Notice>
{/if}

<!-- On a wide screen the invoice is on the left and what goes with it on the right: where
     it stands, the payment and its earlier versions. On a phone that comes before the
     invoice, after what can be done with it: sending it is what comes first. -->
<div class="parts">
	<!-- Everything that can be done with the invoice. -->
	<div class="tools">
		{#if !data.creditedBy}
			<!-- Without scripts the link just leads to the form. -->
			<a
				class="button quiet"
				href="/invoices/{data.id}/edit"
				aria-haspopup={data.number ? 'dialog' : undefined}
				onclick={(event) => {
					if (!data.number) return;
					event.preventDefault();
					asking = 'change';
				}}
			>
				<Pencil size={18} aria-hidden="true" />
				{t.invoices.change}
			</a>
		{/if}
		<!-- In a new window: opened from the home screen of a phone, the app has no way back
		     out of a PDF. -->
		<a class="button quiet" href={pdfHref} target="_blank" rel="noopener">
			<FileText size={18} aria-hidden="true" />
			{t.invoices.viewPdf}
		</a>
		{#if data.number}
			<SharePdf href={pdfHref} revision={data.revision} />
		{/if}
		{#if !data.isCreditNote}
			<form method="POST" action="?/copy" {@attach enhance(submitting)}>
				<button class="button quiet" disabled={busy}>
					<Copy size={18} aria-hidden="true" />
					{t.invoices.copy}
				</button>
			</form>
		{/if}
		{#if !data.draft && !data.isCreditNote && !data.creditedBy}
			<form method="POST" action="?/credit" {@attach enhance(submitting)}>
				<button class="button quiet" disabled={busy}>
					<Undo2 size={18} aria-hidden="true" />
					{t.invoices.makeCredit}
				</button>
			</form>
		{/if}
		{#if !data.creditedBy}
			<button
				type="button"
				class="button bin"
				aria-label={removeLabel}
				title={removeLabel}
				aria-haspopup="dialog"
				onclick={() => (asking = 'remove')}
			>
				<Trash2 size={18} aria-hidden="true" />
			</button>
		{/if}
	</div>

	{#if hasAside}
		<aside>
			{#if data.creditFor}
				<p>
					<a href="/invoices/{data.creditFor.id}">{t.invoices.creditFor(data.creditFor.number)}</a>
				</p>
				{#if data.originalOwes > 0}
					<p>
						<a href="/invoices/{data.creditFor.id}">
							{t.invoices.owedBackOn(money(data.originalOwes), data.creditFor.number)}
						</a>
					</p>
				{/if}
			{/if}

			{#if !data.draft && !data.isCreditNote}
				<section class="card standing">
					{#if data.state === 'open' || data.state === 'late'}
						<div>
							<p class="lead figures">{t.invoices.openAmount(money(data.open))}</p>
							<p class="muted">{t.invoices.dueOn(date(data.dueDate))}</p>
						</div>
					{:else if data.state === 'refund'}
						<div>
							<p class="lead figures">{t.invoices.owedBack(money(data.owedBack))}</p>
							<p class="muted">{t.invoices.owedBackExplained}</p>
						</div>
					{/if}
					{#if data.onBank.length > 0}
						<!-- Before the form, or the same money would be entered by hand as well. -->
						<form class="on-bank" method="POST" action="?/link" {@attach enhance(submitting)}>
							<h2>{t.costs.linkBank}</h2>
							{#each data.onBank as line (line.id)}
								<p>
									{(line.amount > 0 ? t.invoices.onBankReceived : t.invoices.onBankPaid)(
										date(line.date),
										money(Math.abs(line.amount)),
										line.name
									)}
								</p>
								{#if line.shared}
									<a class="button quiet" href="/bank/{line.id}">{t.bank.view}</a>
								{:else}
									<button class="button" name="line" value={line.id} disabled={busy}>
										{t.costs.link}
									</button>
								{/if}
							{/each}
						</form>
					{/if}
					{#if data.payments.length > 0}
						<div class="paid-so-far">
							<h2>{t.invoices.payments}</h2>
							<ul class="payments">
								{#each data.payments as payment (payment.id)}
									{const amount = $derived(money(Math.abs(payment.amount)))}
									{const label = $derived(
										t.invoices.removePaymentLabel(amount, date(payment.paidOn))
									)}
									<li>
										<span>
											<span class="figures amount">{amount}</span>
											<span class="muted when">
												{payment.amount > 0
													? t.invoices.received(formatDateShort(payment.paidOn, t.locale))
													: t.invoices.refunded(formatDateShort(payment.paidOn, t.locale))}
											</span>
										</span>
										<form method="POST" action="?/removePayment">
											<input type="hidden" name="payment" value={payment.id} />
											<!-- Without scripts the button removes at once. -->
											<button
												class="remove"
												aria-label={label}
												title={label}
												aria-haspopup="dialog"
												onclick={(event) => {
													event.preventDefault();
													removing = payment;
												}}
											>
												<Trash2 size={18} aria-hidden="true" />
											</button>
										</form>
									</li>
								{/each}
							</ul>
						</div>
					{/if}
					{#if direction === 'refund' || (data.open > 0 && !justIssued)}
						{@render paymentForm(direction, data.suggested)}
					{/if}
					{#if data.open === 0 || justIssued}
						<!-- Nothing is asked, but money can still have come in: a payment that was
						     removed by mistake, or a client who paid twice. Right after issuing
						     nothing is paid yet, and the invoice has to be sent first. -->
						<details open={form?.direction === 'received'}>
							<summary>
								{data.owedBack > 0 ? t.invoices.addReceipt : t.invoices.addPayment}
							</summary>
							{@render paymentForm('received', data.open > 0 ? data.suggested : '')}
						</details>
					{/if}
					{#if data.creditedBy?.number}
						<p>
							<a href="/invoices/{data.creditedBy.id}">
								{t.invoices.creditedBy(data.creditedBy.number)}
							</a>
						</p>
					{:else if data.creditedBy}
						<p>
							{t.invoices.creditDraftWaiting}
							<a href="/invoices/{data.creditedBy.id}">{t.invoices.openCreditDraft}</a>
						</p>
					{/if}
				</section>
			{/if}
			{#if data.earlier.length > 0}
				<details>
					<summary>{t.invoices.earlierVersions}</summary>
					<ul class="earlier">
						{#each data.earlier as version (version.revision)}
							<li>
								<a href="{pdfHref}?revision={version.revision}" target="_blank" rel="noopener">
									{t.invoices.pdfOf(version.madeOn)}
								</a>
							</li>
						{/each}
					</ul>
				</details>
			{/if}
		</aside>
	{/if}

	<div class="doc">
		{#if question}
			<!-- Only money that comes in can be more than is open. -->
			<OverQuestion over={question.over} onclose={() => (question = null)}>
				<input type="hidden" name="over" value={question.confirm} form="pay-received" />
				<button type="button" class="button quiet" onclick={() => (question = null)}>
					{t.cancel}
				</button>
				<button class="button caution" form="pay-received" disabled={busy}>
					{t.bank.bookAnyway}
				</button>
			</OverQuestion>
		{/if}

		{#if removing}
			{const amount = $derived(money(Math.abs(removing.amount)))}
			{const on = $derived(date(removing.paidOn))}
			<Question tone="caution" title={t.invoices.removePayment} onclose={() => (removing = null)}>
				<p>
					{removing.amount > 0
						? t.invoices.removePaymentQuestion(amount, on)
						: t.invoices.removeRefundQuestion(amount, on)}
				</p>
				<form class="answers" method="POST" action="?/removePayment" {@attach enhance(submitting)}>
					<input type="hidden" name="payment" value={removing.id} />
					<button type="button" class="button quiet" onclick={() => (removing = null)}>
						{t.cancel}
					</button>
					<button class="button caution" disabled={busy}>{t.invoices.deleteConfirm}</button>
				</form>
			</Question>
		{/if}

		{#if asking === 'change' && data.number}
			<Question
				tone="caution"
				title={data.isCreditNote
					? t.invoices.editIssuedCredit(data.number)
					: t.invoices.editIssued(data.number)}
				onclose={() => (asking = null)}
			>
				<p>{t.invoices.alreadyIssued}</p>
				{#if data.filed}<p>{t.vat.filedWarning}</p>{/if}
				<div class="answers">
					<button type="button" class="button quiet" onclick={() => (asking = null)}>
						{t.cancel}
					</button>
					<a class="button caution" href="/invoices/{data.id}/edit">
						{t.invoices.changeConfirm}
					</a>
				</div>
			</Question>
		{:else if asking}
			<Question tone="serious" title={removeLabel} onclose={() => (asking = null)}>
				{#if data.number}
					<p>
						{data.isCreditNote
							? t.invoices.deleteCreditQuestion(data.number)
							: t.invoices.deleteInvoiceQuestion(data.number)}
					</p>
					<p>{data.isCreditNote ? t.invoices.deleteCreditSent : t.invoices.deleteSent}</p>
					{#if data.payments.length > 0}
						<p>{t.invoices.deletePayments}</p>
					{/if}
					{#if data.leavesGap}
						<p>{t.invoices.deleteLeavesGap}</p>
					{/if}
					{#if data.filed}
						<p>{t.vat.filedWarning}</p>
					{/if}
				{:else}
					<p>{t.invoices.deleteQuestion}</p>
				{/if}
				<form class="answers" method="POST" action="?/delete">
					<input type="hidden" name="revision" value={data.revision} />
					<input type="hidden" name="seen" value={data.seen} />
					{#if data.number && !data.isCreditNote}
						<!-- What the question advises for an invoice that was sent, one click away. -->
						<button class="button quiet instead" formaction="?/credit">
							<Undo2 size={20} aria-hidden="true" />
							{t.invoices.makeCredit}
						</button>
					{/if}
					<button type="button" class="button quiet" onclick={() => (asking = null)}>
						{t.cancel}
					</button>
					<button class="button danger sure">{t.invoices.deleteConfirm}</button>
				</form>
			</Question>
		{/if}

		<!-- What issuing settles for good and is easily missed. -->
		{#if ready && (data.draft?.oldDate || data.draft?.firstNumber)}
			<div class="muted settles">
				{#if data.draft.oldDate}
					<form method="POST" action="?/date" {@attach enhance(submitting)}>
						<input type="hidden" name="revision" value={data.revision} />
						{t.invoices.oldDate(date(data.draft.oldDate))}
						<button class="as-link" disabled={busy}>{t.invoices.dateToday}</button>
					</form>
				{/if}
				{#if data.draft.firstNumber}
					{const first = $derived(data.draft.firstNumber)}
					<p>
						{t.invoices.firstNumber(first.year)}
						<span class="number figures">{first.number}</span>.
						{#if first.canSet}
							<a href="/settings/invoice-number?year={first.year}&back=/invoices/{data.id}">
								{t.invoices.otherNumber}
							</a>
						{/if}
					</p>
				{/if}
			</div>
		{/if}

		<InvoicePaper document={data.document} />
	</div>
</div>

<style>
	header {
		display: grid;
		gap: 4px;
	}
	header p {
		overflow-wrap: anywhere;
	}
	.parts,
	.doc,
	aside {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 20px;
		align-content: start;
	}
	@container page (min-width: 62rem) {
		/* A column for the payments only when there is something to put in it. */
		.parts:has(> aside) {
			grid-template-columns: minmax(0, 52rem) minmax(18rem, 1fr);
		}
		.parts {
			/* Payments that are taller than the invoice do not push the tools away from it. */
			grid-template-rows: auto 1fr;
			gap: 20px 24px;
			align-items: start;
		}
		.doc {
			grid-column: 1;
			grid-row: 2;
		}
		aside {
			grid-column: 2;
			grid-row: 1 / span 2;
			position: sticky;
			top: calc(53px + 20px);
			/* The calendar of the payment hangs over the paper next to it. */
			z-index: 1;
		}
	}
	.standing,
	.blocked {
		display: grid;
		gap: 14px;
		justify-items: start;
	}
	.settles {
		display: grid;
		gap: 4px;
		font-size: 0.9375rem;
	}
	.as-link {
		/* Room for a finger, without moving the lines apart. */
		margin-block: -12px;
		padding: 12px 0;
		border: 0;
		background: none;
		color: var(--link);
		font: inherit;
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}
	.number {
		white-space: nowrap;
	}
	.lead {
		font-size: 1.3125rem;
		font-weight: 650;
		line-height: 1.25;
	}
	/* The card is narrow, so here the names stand above the fields, which fill it. */
	.pay {
		display: grid;
		gap: 12px;
		width: 100%;
		max-width: 24rem;
	}
	.pay :global(:is(.box, input)) {
		max-width: none;
	}
	.pay > .button {
		margin-top: 4px;
	}
	.paid-so-far {
		width: 100%;
	}
	.paid-so-far h2,
	.on-bank h2 {
		font-size: 1rem;
	}
	.on-bank {
		display: grid;
		justify-items: start;
		gap: 8px;
		width: 100%;
		padding-bottom: 16px;
		border-bottom: 1px solid var(--rule);
		overflow-wrap: anywhere;
	}
	.payments {
		padding: 0;
		gap: 0;
		list-style: none;
	}
	.payments li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: 10px;
		padding: 6px 0;
		border-bottom: 1px solid var(--rule);
	}
	.amount,
	.when {
		display: block;
	}
	.amount {
		font-weight: 600;
		white-space: nowrap;
	}
	.when {
		font-size: 0.875rem;
	}
	.remove {
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		border: 0;
		border-radius: var(--radius);
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.remove:hover {
		color: var(--serious);
	}
	details {
		width: 100%;
	}
	.explained {
		max-width: 46rem;
	}
	/* On a phone the button that issues the invoice spans the width. */
	@media (max-width: 599px) {
		.issue {
			width: 100%;
		}
	}
	ul {
		margin: 0;
		padding-left: 1.2em;
		display: grid;
		gap: 8px;
	}
	.earlier {
		padding-bottom: 8px;
	}
	details > summary {
		padding: 12px 0;
		cursor: pointer;
	}
</style>
