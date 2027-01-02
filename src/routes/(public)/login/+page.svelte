<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import OriginCheck from '#lib/components/OriginCheck.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);
	const t = $derived(pageTexts());
</script>

<svelte:head>
	<title>{t.login.title} – Stuiver</title>
</svelte:head>

<h1>{t.login.title}</h1>

<OriginCheck configuredOrigin={data.configuredOrigin} />

{#if data.diskProblem}
	<Notice kind="serious"><p>{t.login.notStored(t.disk[data.diskProblem])}</p></Notice>
{/if}

{#if data.pocketId && data.pocketIdProblem}
	<Notice kind="serious"><p>{t.login.pocketIdProblems[data.pocketIdProblem]}</p></Notice>
{/if}

<form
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
		label={t.login.password}
		name="password"
		type="password"
		autocomplete="current-password"
		error={form?.message}
		required
	/>
	<button class="button" disabled={busy}>{t.login.submit}</button>
</form>

{#if data.pocketId}
	<a class="button quiet" href={data.pocketId} data-sveltekit-reload>{t.login.withPocketId}</a>
{/if}

<details>
	<summary>{t.login.forgotPassword}</summary>
	<p>{t.login.resetHelp}</p>
	<p><code>docker exec -it stuiver node scripts/reset-password.js</code></p>
</details>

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
	details {
		color: var(--muted);
		font-size: 0.9375rem;
	}
	summary {
		color: var(--link);
		cursor: pointer;
		width: fit-content;
		padding: 6px 0;
	}
	details p {
		margin-top: 8px;
	}
</style>
