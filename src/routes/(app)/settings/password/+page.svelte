<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
	let busy = $state(false);
	const t = $derived(pageTexts());
</script>

<svelte:head>
	<title>{t.changePassword.title} – Stuiver</title>
</svelte:head>

<a class="back" href="/settings">{t.settings.title}</a>
<h1>{t.changePassword.title}</h1>

{#if form?.changed}
	<Notice kind="good">
		<p>{t.changePassword.changed}</p>
	</Notice>
{/if}

<form
	class="card"
	method="POST"
	{@attach enhance(() => {
		busy = true;
		return async ({ update }) => {
			await update();
			busy = false;
		};
	})}
>
	<input
		class="aside"
		type="text"
		name="username"
		value="admin"
		autocomplete="username"
		readonly
		tabindex="-1"
		aria-hidden="true"
	/>
	<Field
		label={t.changePassword.current}
		name="current"
		type="password"
		autocomplete="current-password"
		error={form?.errors?.current}
		required
	/>
	<Field
		label={t.changePassword.next}
		name="next"
		type="password"
		autocomplete="new-password"
		hint={t.password.lengthHint}
		error={form?.errors?.next}
		required
	/>
	<Field
		label={t.changePassword.repeat}
		name="repeat"
		type="password"
		autocomplete="new-password"
		error={form?.errors?.repeat}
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
		max-width: 26rem;
	}
	.aside {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
		pointer-events: none;
	}
</style>
