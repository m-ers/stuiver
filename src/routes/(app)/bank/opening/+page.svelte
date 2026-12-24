<script lang="ts">
	import { Trash2 } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import DateField from '#lib/components/DateField.svelte';
	import Field from '#lib/components/Field.svelte';
	import Question from '#lib/components/Question.svelte';
	import { accountLabel, MAX_ACCOUNT_NAME } from '#lib/bank/account.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());
	const title = $derived(data.several ? accountLabel(data, t.bank.account) : t.bank.opening);
	let asking = $state(false);
</script>

<svelte:head>
	<title>{title} – Stuiver</title>
</svelte:head>

<a class="back" href="/bank">{t.bank.title}</a>
<h1>{title}</h1>

{#if data.needsIban}
	<p><a href="/settings/payment">{t.bank.ibanFirst}</a></p>
{:else}
	{#key data.id}
		<form class="form" method="POST" action="?/save" novalidate {@attach enhance()}>
			<input type="hidden" name="account" value={data.id} />
			<div class="group">
				{#if data.several}
					<p class="muted iban">{data.iban}</p>
					<Field
						label={t.bank.accountName}
						note={t.optional}
						name="name"
						value={form?.name ?? data.name}
						maxlength={MAX_ACCOUNT_NAME}
						autocomplete="off"
					/>
				{/if}
				<p>{t.bank.openingExplained}</p>
				<DateField
					label={t.bank.openingDate}
					name="date"
					value={form?.date ?? data.date}
					error={form?.errors.date}
					width="short"
					max={data.today}
					required={!data.several}
				/>
				<!-- No numeric keypad: that of a phone has no minus sign. -->
				<Field
					label={t.bank.openingAmount}
					name="amount"
					value={form?.amount ?? data.amount}
					error={form?.errors.amount}
					autocomplete="off"
					width="short"
					required={!data.several}
				/>
				<p class="muted">{t.bank.openingNegative}</p>
				{#if data.suggested}<p class="muted">{t.bank.openingSuggested}</p>{/if}
			</div>
			<div class="end">
				<button class="button">{t.save}</button>
				<a class="button quiet" href="/bank">{t.cancel}</a>
				{#if data.isSet}
					<button class="button quiet" formaction="?/remove">{t.bank.removeOpening}</button>
				{/if}
				{#if data.removable}
					<button
						type="button"
						class="button danger bin"
						aria-label={t.bank.removeAccount}
						title={t.bank.removeAccount}
						aria-haspopup="dialog"
						onclick={() => (asking = true)}
					>
						<Trash2 size={20} aria-hidden="true" />
					</button>
				{/if}
			</div>
		</form>
	{/key}
{/if}

{#if asking}
	<Question tone="serious" title={t.bank.removeAccount} onclose={() => (asking = false)}>
		<p>{t.bank.removeAccountQuestion(accountLabel(data, t.bank.account))}</p>
		<form class="answers" method="POST" action="?/removeAccount">
			<input type="hidden" name="account" value={data.id} />
			<button type="button" class="button quiet" onclick={() => (asking = false)}>
				{t.cancel}
			</button>
			<button class="button danger sure">{t.bank.removeAccountConfirm}</button>
		</form>
	</Question>
{/if}

<style>
	.end {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}
	.bin {
		width: var(--tap);
		padding: 0;
		margin-left: auto;
	}
	.iban {
		overflow-wrap: anywhere;
	}
</style>
