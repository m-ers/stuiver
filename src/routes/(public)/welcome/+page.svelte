<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import OriginCheck from '#lib/components/OriginCheck.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);
	const t = $derived(pageTexts());

	const title = $derived(data.askName ? t.welcome.createAccount : t.welcome.setPassword);
</script>

<svelte:head>
	<title>{title} – Stuiver</title>
</svelte:head>

<h1>{title}</h1>

<OriginCheck configuredOrigin={data.configuredOrigin} />

<!-- novalidate: the server answers with its own messages, all at once. -->
<form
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
	{#if data.askName}
		<Field
			label={t.welcome.name}
			name="name"
			value={form?.name ?? ''}
			autocomplete="name"
			error={form?.errors?.name}
			required
		/>
	{/if}
	<!-- Lets a password manager save the password under a recognisable name. -->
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
		label={t.welcome.password}
		name="password"
		type="password"
		autocomplete="new-password"
		hint={t.password.lengthHint}
		error={form?.errors?.password}
		required
	/>
	<Field
		label={t.welcome.repeatPassword}
		name="repeat"
		type="password"
		autocomplete="new-password"
		error={form?.errors?.repeat}
		required
	/>
	<button class="button" disabled={busy}>{data.askName ? t.welcome.createAccount : t.save}</button>
</form>

<style>
	form {
		display: grid;
		gap: 18px;
	}
	.aside {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
		pointer-events: none;
	}
</style>
