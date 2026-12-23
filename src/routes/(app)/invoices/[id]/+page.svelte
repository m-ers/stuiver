<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import InvoicePaper from '#lib/components/InvoicePaper.svelte';
	import Notice from '#lib/components/Notice.svelte';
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

{#if data.done === 'issued' && data.number}
	<Notice kind="good">
		<p>
			{data.isCreditNote ? t.invoices.creditIssued(data.number) : t.invoices.issued(data.number)}
		</p>
	</Notice>
{:else if data.done === 'changed'}
	<Notice kind="good"><p>{t.invoices.changed}</p></Notice>
{:else if data.done === 'stale' && data.draft}
	<Notice kind="warn"><p>{t.invoices.changedBeforeIssue}</p></Notice>
{/if}
{#if data.unprintable.length > 0}
	<Notice kind="warn"><p>{t.invoices.unprintable(data.unprintable.join(' '))}</p></Notice>
{/if}
{#if form?.creditError}
	<Notice kind="serious"><p>{form.creditError}</p></Notice>
{/if}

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
			<form class="pay" method="POST" action="?/paid" novalidate {@attach enhance(submitting)}>
				<Field
					label={t.invoices.paidOn}
					name="paidOn"
					type="date"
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
				<a href="/invoices/{data.creditedBy.id}">{t.invoices.creditedBy(data.creditedBy.number)}</a>
			</p>
		{:else if data.creditedBy}
			<p>
				{t.invoices.creditDraftWaiting}
				<a href="/invoices/{data.creditedBy.id}">{t.invoices.openCreditDraft}</a>
			</p>
		{/if}
	</section>
{/if}

<div class="tools">
	{#if !data.creditedBy}
		<a class="button quiet" href="/invoices/{data.id}/edit">{t.invoices.change}</a>
	{/if}
	<!-- In a new window: opened from the home screen of a phone, the app has no way back
	     out of a PDF. -->
	<a class="button quiet" href={pdfHref} target="_blank" rel="noopener">{t.invoices.viewPdf}</a>
	{#if !data.draft && !data.isCreditNote && !data.creditedBy}
		<form method="POST" action="?/credit" {@attach enhance(submitting)}>
			<button class="button quiet" disabled={busy}>{t.invoices.makeCredit}</button>
		</form>
	{/if}
</div>

<InvoicePaper document={data.document} />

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

{#if data.draft}
	{#if data.draft.blockers.length > 0}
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
	{:else}
		<div class="issue">
			{#if data.draft.korWarning}
				<Notice kind="warn"><p>{data.draft.korWarning}</p></Notice>
			{/if}
			<form method="POST" action="?/issue" {@attach enhance(submitting)}>
				<input type="hidden" name="revision" value={data.revision} />
				<button class="button" disabled={busy}>
					{data.isCreditNote ? t.invoices.issueCredit : t.invoices.issue}
				</button>
			</form>
			{#if data.draft.firstNumber}
				<p class="muted">
					{t.invoices.firstNumber}
					<span class="number figures">{data.draft.firstNumber}</span>.
					<a href="/settings/invoice-number">{t.invoices.otherNumber}</a>
				</p>
			{/if}
		</div>
	{/if}

	<details class="remove">
		<summary class="button danger">{t.invoices.deleteDraft}</summary>
		<form method="POST" action="?/delete">
			<input type="hidden" name="revision" value={data.revision} />
			<p>{t.invoices.deleteQuestion}</p>
			<button class="button danger sure">{t.invoices.deleteConfirm}</button>
		</form>
	</details>
{:else if data.number && !data.creditedBy}
	<details class="remove">
		<summary class="button danger">
			{data.isCreditNote ? t.invoices.deleteCredit : t.invoices.deleteInvoice}
		</summary>
		<form method="POST" action="?/delete">
			<input type="hidden" name="revision" value={data.revision} />
			<p>
				{data.isCreditNote
					? t.invoices.deleteCreditQuestion(data.number)
					: t.invoices.deleteInvoiceQuestion(data.number)}
			</p>
			<p>{data.isCreditNote ? t.invoices.deleteCreditSent : t.invoices.deleteSent}</p>
			{#if data.leavesGap}
				<p>{t.invoices.deleteLeavesGap}</p>
			{/if}
			<button class="button danger sure">{t.invoices.deleteConfirm}</button>
		</form>
	</details>
{/if}

<style>
	header {
		display: grid;
		gap: 4px;
	}
	header p {
		overflow-wrap: anywhere;
	}
	.standing,
	.blocked,
	.issue {
		display: grid;
		gap: 14px;
		justify-items: start;
	}
	.issue form {
		width: 100%;
	}
	.issue .muted {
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
		gap: 10px;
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
	details:not(.remove) > summary {
		padding: 12px 0;
		cursor: pointer;
	}
</style>
