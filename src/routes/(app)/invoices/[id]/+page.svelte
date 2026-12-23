<script lang="ts">
	import { enhance } from '$app/forms';
	import { Copy, FileCheck, FileText, Pencil, Trash2, Undo2 } from '@lucide/svelte';
	import DateField from '#lib/components/DateField.svelte';
	import InvoicePaper from '#lib/components/InvoicePaper.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Question from '#lib/components/Question.svelte';
	import SharePdf from '#lib/components/SharePdf.svelte';
	import StateBadge from '#lib/components/StateBadge.svelte';
	import { formatDate } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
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

	const submitting = () => {
		busy = true;
		return async ({ update }: { update: () => Promise<void> }) => {
			await update();
			busy = false;
		};
	};
</script>

<svelte:head>
	<title>{title} – Stuiver</title>
</svelte:head>

<a class="back" href="/invoices">{t.invoices.title}</a>
<header>
	<div class="page-head">
		<h1>{title}</h1>
		<StateBadge state={data.state} />
	</div>
	<p><a href="/clients/{data.client.id}">{data.client.name}</a></p>
</header>

{#if data.draft && data.creditFor}
	<!-- A credit note is made for you: say what it does and what is still to do. -->
	<p class="muted explained">{t.invoices.creditDraftExplained(data.creditFor.number)}</p>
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
	<Notice kind="good"><p>{t.invoices.copied}</p></Notice>
{:else if data.done === 'changed'}
	<Notice kind="good"><p>{t.invoices.changed}</p></Notice>
{:else if data.done === 'stale' && data.draft}
	<Notice kind="warn"><p>{t.invoices.changedBeforeIssue}</p></Notice>
{/if}
{#if data.filed}
	<Notice kind="warn"><p>{t.vat.filedWarning}</p></Notice>
{/if}
{#if data.unprintable.length > 0}
	<Notice kind="warn"><p>{t.invoices.unprintable(data.unprintable.join(' '))}</p></Notice>
{/if}
{#if form?.creditError}
	<Notice kind="serious"><p>{form.creditError}</p></Notice>
{/if}
{#if form?.copyError}
	<Notice kind="serious"><p>{form.copyError}</p></Notice>
{/if}

<!-- On a wide screen the invoice is on the left and what goes with it on the right: where
     it stands, the payment and its earlier versions. On a phone that comes first. -->
<div class="sheet">
	{#if hasAside}
		<aside>
			{#if data.creditFor}
				<p>
					<a href="/invoices/{data.creditFor.id}">{t.invoices.creditFor(data.creditFor.number)}</a>
				</p>
			{/if}

			{#if !data.draft && !data.isCreditNote}
				<section class="card standing">
					{#if data.state === 'open' || data.state === 'late'}
						<div>
							<p class="lead figures">{t.invoices.openAmount(formatMoney(data.open, t.locale))}</p>
							<p class="muted">{t.invoices.dueOn(date(data.dueDate))}</p>
							{#if data.paidOn}
								<!-- The invoice was raised after it was paid: the rest is open again. -->
								<p class="muted">
									{t.invoices.paidBefore(formatMoney(data.paidAmount, t.locale), date(data.paidOn))}
								</p>
							{/if}
						</div>
						<form
							class="pay"
							method="POST"
							action="?/paid"
							novalidate
							{@attach enhance(submitting)}
						>
							<DateField
								label={t.invoices.paidOn}
								name="paidOn"
								value={form?.paidOn ?? data.today}
								max={data.today}
								error={form?.paidOnError}
								width="short"
								required
							/>
							<button class="button" disabled={busy}>{t.invoices.markPaid}</button>
						</form>
					{:else if data.paidOn}
						<p class="lead">{t.invoices.paidOnLine(date(data.paidOn))}</p>
						<form method="POST" action="?/unpaid" {@attach enhance(submitting)}>
							<button class="button quiet" disabled={busy}>{t.invoices.undoPaid}</button>
						</form>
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
			<Notice kind="warn"><p>{data.draft.korWarning}</p></Notice>
		{/if}

		<!-- Everything that can be done with the invoice, above the invoice itself. -->
		<div class="tools">
			{#if ready}
				<form class="issue" method="POST" action="?/issue" {@attach enhance(submitting)}>
					<input type="hidden" name="revision" value={data.revision} />
					<button class="button" disabled={busy}>
						<FileCheck size={20} aria-hidden="true" />
						{data.isCreditNote ? t.invoices.issueCredit : t.invoices.issue}
					</button>
				</form>
			{/if}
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
					<Pencil size={20} aria-hidden="true" />
					{t.invoices.change}
				</a>
			{/if}
			<!-- In a new window: opened from the home screen of a phone, the app has no way back
			     out of a PDF. -->
			<a class="button quiet" href={pdfHref} target="_blank" rel="noopener">
				<FileText size={20} aria-hidden="true" />
				{t.invoices.viewPdf}
			</a>
			{#if data.number}
				<SharePdf href={pdfHref} revision={data.revision} />
			{/if}
			{#if !data.isCreditNote}
				<form method="POST" action="?/copy" {@attach enhance(submitting)}>
					<button class="button quiet" disabled={busy}>
						<Copy size={20} aria-hidden="true" />
						{t.invoices.copy}
					</button>
				</form>
			{/if}
			{#if !data.draft && !data.isCreditNote && !data.creditedBy}
				<form method="POST" action="?/credit" {@attach enhance(submitting)}>
					<button class="button quiet" disabled={busy}>
						<Undo2 size={20} aria-hidden="true" />
						{t.invoices.makeCredit}
					</button>
				</form>
			{/if}
			{#if !data.creditedBy}
				<button
					type="button"
					class="button danger bin"
					aria-label={removeLabel}
					title={removeLabel}
					aria-haspopup="dialog"
					onclick={() => (asking = 'remove')}
				>
					<Trash2 size={20} aria-hidden="true" />
				</button>
			{/if}
		</div>

		{#if asking === 'change' && data.number}
			<Question
				tone="caution"
				title={data.isCreditNote
					? t.invoices.editIssuedCredit(data.number)
					: t.invoices.editIssued(data.number)}
				onclose={() => (asking = null)}
			>
				<p>{t.invoices.alreadyIssued}</p>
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
					{#if data.leavesGap}
						<p>{t.invoices.deleteLeavesGap}</p>
					{/if}
				{:else}
					<p>{t.invoices.deleteQuestion}</p>
				{/if}
				<form class="answers" method="POST" action="?/delete">
					<input type="hidden" name="revision" value={data.revision} />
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

		{#if data.draft?.firstNumber && ready}
			<p class="muted first-number">
				{t.invoices.firstNumber}
				<span class="number figures">{data.draft.firstNumber}</span>.
				<a href="/settings/invoice-number">{t.invoices.otherNumber}</a>
			</p>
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
	.sheet,
	.doc,
	aside {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 20px;
		align-content: start;
	}
	@container page (min-width: 62rem) {
		.sheet {
			grid-template-columns: minmax(0, 52rem) minmax(16rem, 1fr);
			gap: 20px 32px;
			align-items: start;
		}
		.doc {
			grid-column: 1;
			grid-row: 1;
		}
		aside {
			grid-column: 2;
			grid-row: 1;
			position: sticky;
			top: calc(53px + 20px);
		}
	}
	.standing,
	.blocked {
		display: grid;
		gap: 14px;
		justify-items: start;
	}
	.first-number {
		font-size: 0.9375rem;
	}
	.number {
		white-space: nowrap;
	}
	.lead {
		font-size: 1.1875rem;
		font-weight: 650;
	}
	.pay {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: 12px;
		width: 100%;
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}
	/* Removing stands apart from the rest, at the far end. */
	.bin {
		margin-left: auto;
		width: var(--tap);
		padding: 0;
	}
	.explained {
		max-width: 46rem;
	}
	/* On a phone the button that issues the invoice spans the width, with the rest under it
	   on one row. */
	@media (max-width: 599px) {
		.tools .button {
			padding: 0 14px;
		}
		.tools .bin {
			padding: 0;
		}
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
