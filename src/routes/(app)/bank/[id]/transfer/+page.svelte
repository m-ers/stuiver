<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { accountLabel, MAX_ACCOUNT_NAME } from '#lib/bank/account.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());
</script>

<svelte:head>
	<title>{t.bank.transfer} – Stuiver</title>
</svelte:head>

<a class="back" href="/bank/{data.id}">{t.bank.line}</a>
<h1>{t.bank.transfer}</h1>
<p class="muted">{t.bank.transferExplained}</p>

{#if form?.error}
	<Notice kind="serious"><p>{form.error}</p></Notice>
{/if}

{#if data.accounts.length > 0}
	<form class="accounts" method="POST" action="?/choose" {@attach enhance()}>
		{#each data.accounts as account (account.id)}
			<button class="button quiet" name="account" value={account.id}>
				{(data.amount > 0 ? t.bank.transferFrom : t.bank.transferTo)(
					accountLabel(account, t.bank.account)
				)}
			</button>
		{/each}
	</form>
{/if}

<form class="form" method="POST" action="?/add" novalidate {@attach enhance()}>
	<div class="group">
		<h2>{data.accounts.length > 0 ? t.bank.otherOwnAccount : t.bank.newAccount}</h2>
		<Field
			label={t.bank.iban}
			name="iban"
			value={form?.iban ?? data.counterIban}
			error={form?.ibanError}
			autocomplete="off"
			autocapitalize="characters"
			required
		/>
		<Field
			label={t.bank.accountName}
			note={t.optional}
			hint={t.bank.accountNameHint}
			name="name"
			value={form?.name ?? ''}
			maxlength={MAX_ACCOUNT_NAME}
			autocomplete="off"
		/>
	</div>
	<div>
		<button class="button">{t.bank.addAndBook}</button>
	</div>
</form>

<style>
	.accounts {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}
	.accounts button {
		overflow-wrap: anywhere;
	}
</style>
