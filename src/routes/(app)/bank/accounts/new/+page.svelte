<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import { MAX_ACCOUNT_NAME } from '#lib/bank/account.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
	const t = $derived(pageTexts());
</script>

<svelte:head>
	<title>{t.bank.addAccount} – Stuiver</title>
</svelte:head>

<a class="back" href="/bank">{t.bank.title}</a>
<h1>{t.bank.addAccount}</h1>

<form class="form" method="POST" novalidate {@attach enhance()}>
	<div class="group">
		<Field
			label={t.bank.iban}
			name="iban"
			value={form?.iban ?? ''}
			error={form?.error}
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
	<div class="end">
		<button class="button">{t.save}</button>
		<a class="button quiet" href="/bank">{t.cancel}</a>
	</div>
</form>

<style>
	.end {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}
</style>
