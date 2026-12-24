<script lang="ts">
	import InvoiceList from '#lib/components/InvoiceList.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { telHref } from '#lib/client.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());

	const client = $derived(data.client);
	const money = (cents: number) => formatMoney(cents, t.locale);
	const place = $derived([client.postcode, client.city].filter(Boolean).join(' '));
	const hasDetails = $derived(
		[
			client.contact,
			client.address,
			place,
			client.email,
			client.phone,
			client.kvk,
			client.vatId
		].some(Boolean) || client.paymentTermDays !== null
	);
</script>

<svelte:head>
	<title>{client.name} – Stuiver</title>
</svelte:head>

<a class="back" href="/clients">{t.clients.title}</a>
<div class="page-head">
	<h1>{client.name}</h1>
	<div class="actions">
		<a class="button quiet" href="/clients/{client.id}/edit">{t.clients.change}</a>
		<a class="button" href="/invoices/new?client={client.id}">{t.invoices.add}</a>
	</div>
</div>

{#if form?.error}
	<Notice kind="serious"><p>{form.error}</p></Notice>
{/if}

<dl class="facts">
	<div class={{ late: data.owing.late > 0 }}>
		<dt>{t.clients.open}</dt>
		<dd class="figures">
			{money(data.owing.open)}
			{#if data.owing.late > 0}
				<small>{t.clients.lateAmount(money(data.owing.late))}</small>
			{/if}
		</dd>
	</div>
	<div>
		<dt>{t.clients.revenue(data.year)}</dt>
		<dd class="figures">{money(data.revenue)}</dd>
	</div>
	{#if data.daysToPay !== null}
		<div>
			<dt>{t.clients.usuallyPays}</dt>
			<dd>{t.settings.days(data.daysToPay)}</dd>
		</div>
	{/if}
</dl>

{#if hasDetails}
	<div class="card details">
		{#if client.contact}<p>{t.clients.attention(client.contact)}</p>{/if}
		{#if client.address}<p>{client.address}</p>{/if}
		{#if place}<p>{place}</p>{/if}
		{#if client.email}<p><a href="mailto:{client.email}">{client.email}</a></p>{/if}
		{#if client.phone}<p><a href={telHref(client.phone)}>{client.phone}</a></p>{/if}
		{#if client.kvk}<p>{t.clients.kvkLine(client.kvk)}</p>{/if}
		{#if client.vatId}<p>{t.clients.vatIdLine(client.vatId)}</p>{/if}
		{#if client.paymentTermDays !== null}
			<p>{t.clients.paymentTermLine(t.settings.days(client.paymentTermDays))}</p>
		{/if}
	</div>
{/if}

<section>
	<div class="page-head">
		<h2>{t.clients.invoices}</h2>
	</div>
	{#if data.invoices.length > 0}
		<InvoiceList invoices={data.invoices} today={data.today} showClient={false} />
	{:else}
		<p class="muted">{t.clients.noInvoices}</p>
	{/if}
</section>

{#if data.invoices.length === 0}
	<details class="remove">
		<summary class="button danger">{t.clients.delete}</summary>
		<form method="POST" action="?/delete">
			<p>{t.clients.deleteQuestion}</p>
			<button class="button danger sure">{t.clients.deleteConfirm}</button>
		</form>
	</details>
{/if}

<style>
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.facts {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 32px;
	}
	dt {
		color: var(--muted);
		font-size: 0.9375rem;
	}
	dd {
		font-size: 1.25rem;
		font-weight: 700;
	}
	dd small {
		font-size: 0.875rem;
		font-weight: 600;
	}
	.late {
		color: var(--serious);
	}
	.details {
		overflow-wrap: anywhere;
	}
	section {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 14px;
	}
</style>
