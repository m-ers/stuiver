<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);
	const t = $derived(pageTexts());
</script>

<svelte:head>
	<title>{t.account.title} – Stuiver</title>
</svelte:head>

<a class="back" href="/settings">{t.settings.title}</a>
<h1>{t.account.title}</h1>

{#if form?.saved}
	<Notice kind="good"><p>{t.account.saved}</p></Notice>
{/if}

<form
	class="card"
	method="POST"
	novalidate
	{@attach enhance(() => {
		busy = true;
		return async ({ update }) => {
			await update({ reset: false });
			busy = false;
		};
	})}
>
	<Field
		label={t.account.name}
		name="name"
		value={form?.name ?? data.name}
		autocomplete="name"
		error={form?.error}
		required
	/>
	<button class="button" disabled={busy}>{t.save}</button>
</form>

<style>
	.back {
		justify-self: start;
		margin-bottom: -12px;
		font-size: 0.9375rem;
	}
	.back::before {
		content: '‹ ';
	}
	form {
		display: grid;
		gap: 18px;
		justify-items: start;
	}
	form :global(.field) {
		width: 100%;
	}
</style>
