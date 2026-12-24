<script lang="ts">
	import { formatDate } from '#lib/dates.ts';
	import Notice from '#lib/components/Notice.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatIban } from '#lib/validation.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());

	const missing = $derived(
		new Intl.ListFormat(t.locale, { style: 'long', type: 'conjunction' }).format(
			data.missing.map((detail) => t.company.missing[detail])
		)
	);
	const company = $derived(data.company);
	const filledIn = $derived(company.name !== '');

	const builtOn = $derived(
		new Intl.DateTimeFormat(t.locale, { dateStyle: 'long', timeZone: 'Europe/Amsterdam' }).format(
			new Date(data.build.builtAt)
		)
	);
</script>

<svelte:head>
	<title>{t.settings.title} – Stuiver</title>
</svelte:head>

<h1>{t.settings.title}</h1>

<section class="card">
	<div class="heading">
		<h2>{t.settings.company}</h2>
		{#if filledIn}<a href="/settings/company">{t.settings.change}</a>{/if}
	</div>

	{#if !filledIn}
		<p class="muted">{t.settings.companyEmpty}</p>
		<a class="button" href="/settings/company">{t.settings.completeCompany}</a>
	{:else}
		{#if data.missing.length > 0}
			<Notice kind="warn"><p>{t.settings.companyIncomplete(missing)}</p></Notice>
		{/if}
		<dl>
			<div>
				<dt>{t.settings.companyName}</dt>
				<dd>{company.name}</dd>
			</div>
			{#if company.address || company.postcode || company.city}
				<div>
					<dt>{t.settings.address}</dt>
					<dd>
						{#if company.address}<span>{company.address}</span>{/if}
						<span>{[company.postcode, company.city].filter(Boolean).join(' ')}</span>
					</dd>
				</div>
			{/if}
			{#if company.kvk}<div>
					<dt>{t.settings.kvk}</dt>
					<dd>{company.kvk}</dd>
				</div>{/if}
			<div>
				<dt>{t.settings.vatScheme}</dt>
				<dd>
					<span>{t.vatSchemes[company.vatScheme].label}</span>
					{#each data.planned as change (change.since)}
						<span class="muted">
							{t.settings.vatSchemeFrom(
								formatDate(change.since, t.locale),
								t.vatSchemes[change.scheme].label
							)}
						</span>
					{/each}
				</dd>
			</div>
			{#if company.vatId}<div>
					<dt>{t.settings.vatId}</dt>
					<dd>{company.vatId}</dd>
				</div>{/if}
			{#if company.iban}
				<div>
					<dt>{t.settings.iban}</dt>
					<dd>
						<span>{formatIban(company.iban)}</span>
						{#if company.accountHolder}<span class="muted">
								{t.settings.accountHolder(company.accountHolder)}
							</span>{/if}
					</dd>
				</div>
			{/if}
			<div>
				<dt>{t.settings.paymentTerm}</dt>
				<dd>{t.settings.days(company.paymentTermDays)}</dd>
			</div>
			{#if company.email}<div>
					<dt>{t.settings.email}</dt>
					<dd>{company.email}</dd>
				</div>{/if}
			{#if company.phone}<div>
					<dt>{t.settings.phone}</dt>
					<dd>{company.phone}</dd>
				</div>{/if}
		</dl>
	{/if}
</section>

<ul class="card rows">
	<li>
		<a href="/settings/account">
			<span>{t.settings.name}</span>
			<span class="value">{data.name}</span>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
		</a>
	</li>
	<li>
		<a href="/settings/invoice-number">
			<span>{t.settings.nextInvoiceNumber}</span>
			<span class="value figures">{data.nextInvoiceNumber}</span>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
		</a>
	</li>
	<li>
		<a href="/settings/data">
			<span>{t.settings.data}</span>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
		</a>
	</li>
	<li>
		<a href="/settings/password">
			<span>{t.settings.changePassword}</span>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
		</a>
	</li>
</ul>

<form method="POST" action="?/logout">
	<button class="button quiet">{t.settings.logout}</button>
</form>

<p class="muted version">
	Stuiver {data.build.version}<br />
	{data.build.commit
		? t.settings.builtFromCommit(data.build.commit, builtOn)
		: t.settings.built(builtOn)}
</p>

<style>
	section {
		display: grid;
		gap: 14px;
		justify-items: start;
	}
	.heading {
		width: 100%;
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 16px;
	}
	dl {
		width: 100%;
		border-top: 1px solid var(--rule);
	}
	dl div {
		display: grid;
		gap: 0 12px;
		padding: 10px 0;
		border-bottom: 1px solid var(--rule);
	}
	dl div:last-child {
		border-bottom: 0;
		padding-bottom: 0;
	}
	dt {
		color: var(--muted);
		font-size: 0.9375rem;
	}
	dd {
		overflow-wrap: anywhere;
	}
	dd span {
		display: block;
	}
	/* On a phone each label sits above its value; with more room they sit side by side. */
	@media (min-width: 480px) {
		dl div {
			grid-template-columns: 10rem minmax(0, 1fr);
		}
		dt {
			font-size: inherit;
		}
	}

	/* The number is read in full; on a narrow phone its label takes two lines. */
	.rows .value.figures {
		flex: none;
	}

	.version {
		font-size: 0.875rem;
	}
</style>
