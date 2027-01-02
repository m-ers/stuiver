<script lang="ts">
	import { ChevronRight } from '@lucide/svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { settingsFor } from '#lib/company.ts';
	import { formatDate } from '#lib/dates.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatIban } from '#lib/validation.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());
	const s = $derived(t.settings);
	const company = $derived(data.company);

	const missing = $derived(
		new Intl.ListFormat(t.locale, { style: 'long', type: 'conjunction' }).format(
			data.missing.map((detail) => t.company.missing[detail])
		)
	);

	const vat = $derived(
		[
			t.vatSchemes[company.vatScheme].label,
			...(company.vatScheme === 'standard' ? [s.perPeriod[company.vatPeriod]] : [])
		].join(', ')
	);

	type Row = { href: string; label: string; value?: string; image?: string; note?: string };
	const groups = $derived<{ title: string; rows: Row[] }[]>([
		{
			title: s.groups.business,
			rows: [
				{ href: '/settings/company', label: s.company, value: company.name || s.notFilledIn },
				{
					href: '/settings/vat',
					label: t.company.vat,
					value: vat,
					note: [
						...data.planned.map((change) =>
							s.vatSchemeFrom(formatDate(change.since, t.locale), t.vatSchemes[change.scheme].label)
						),
						...data.plannedPeriods.map((choice) =>
							s.vatSchemeFrom(String(choice.since), s.perPeriod[choice.period])
						)
					].join(', ')
				}
			]
		},
		{
			title: s.groups.invoices,
			rows: [
				{
					href: '/settings/company/logo',
					label: t.logo.title,
					...(data.logo ? { image: `/logo/${data.logo}` } : { value: s.none })
				},
				{
					href: '/settings/payment',
					label: s.payment,
					value: company.iban ? formatIban(company.iban) : s.notFilledIn
				},
				{
					href: '/settings/invoice-number',
					label: s.nextInvoiceNumber,
					value: data.nextInvoiceNumber
				}
			]
		},
		{
			title: s.groups.data,
			rows: [
				{ href: '/bank', label: s.bankAccounts, value: s.accounts(data.bankAccounts) },
				{ href: '/settings/data', label: s.data }
			]
		},
		{
			title: s.groups.app,
			rows: [
				{
					href: '/settings/appearance',
					label: t.appearance.title,
					value: t.appearance.themes[data.theme].label
				},
				{ href: '/settings/account', label: s.name, value: data.name },
				{ href: '/settings/password', label: s.password }
			]
		}
	]);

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

{#if data.saved === 'logo'}
	<Notice kind="good"><p>{t.logo.saved}</p></Notice>
{/if}

{#if data.missing.length > 0}
	<Notice kind="warn">
		<p>{s.companyIncomplete(missing)}</p>
		<p><a href={settingsFor(data.missing)}>{s.completeCompany}</a></p>
	</Notice>
{/if}

<!-- In two columns on a wide screen, so that a value stays near what it is the value of. -->
<div class="groups">
	{#each groups as group (group.title)}
		<section>
			<h2>{group.title}</h2>
			<ul class="card">
				{#each group.rows as row (row.href)}
					<li>
						<a href={row.href}>
							<span class="label">{row.label}</span>
							<span class="value">
								{#if row.image}
									<img src={row.image} alt={t.logo.current} />
								{:else}
									{row.value}
								{/if}
								{#if row.note}<small>{row.note}</small>{/if}
							</span>
							<ChevronRight size={20} aria-hidden="true" />
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</div>

<form method="POST" action="?/logout">
	<button class="button quiet">{s.logout}</button>
</form>

<p class="muted version">
	Stuiver {data.build.version}<br />
	{data.build.commit ? s.builtFromCommit(data.build.commit, builtOn) : s.built(builtOn)}
</p>

<style>
	/* Two columns that each flow on their own, so a short group leaves no gap beside it. */
	@container page (min-width: 52rem) {
		.groups {
			columns: 2;
			column-gap: 32px;
		}
	}
	section {
		display: grid;
		gap: 8px;
		margin-bottom: 20px;
		break-inside: avoid;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0 16px;
	}
	li + li {
		border-top: 1px solid var(--rule);
	}
	a {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 56px;
		padding: 8px 0;
		color: var(--ink);
		text-decoration: none;
	}
	a :global(svg) {
		flex: none;
		color: var(--muted);
	}
	.label {
		font-weight: 600;
	}
	.value {
		display: grid;
		justify-items: end;
		flex: 1;
		min-width: 0;
		color: var(--muted);
		text-align: right;
		overflow-wrap: anywhere;
	}
	.value img {
		max-width: 7rem;
		height: 2rem;
		padding: 3px;
		background: #fff;
		object-fit: contain;
	}
	.version {
		font-size: 0.875rem;
	}
</style>
