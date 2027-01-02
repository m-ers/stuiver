<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import ClientPicker from '#lib/components/ClientPicker.svelte';
	import Question from '#lib/components/Question.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(pageTexts());
	const m = $derived(t.clients.merge);

	/*
	  Which contact to merge with is in the address. With scripts the question is asked in a
	  pop-up; without them it stands on the page that comes back.
	*/
	const asked = $derived(page.url.searchParams.get('with'));
	const choices = $derived(
		data.others.map(({ id, name, city }) => ({ id, name: [name, city].filter(Boolean).join(', ') }))
	);
	const other = $derived(data.others.find((one) => String(one.id) === asked));
	let live = $state(false);
	$effect(() => {
		live = true;
	});

	const moved = $derived.by(() => {
		if (!other) return '';
		const { invoices, costs, drafts } = other.moved;
		return new Intl.ListFormat(t.locale, { style: 'long', type: 'conjunction' }).format(
			[
				invoices > 0 ? m.invoices(invoices) : '',
				costs > 0 ? m.costs(costs) : '',
				drafts > 0 ? m.drafts(drafts) : ''
			].filter(Boolean)
		);
	});
	const detail = $derived({
		contact: t.clients.contact,
		address: t.clients.addressGroup,
		email: t.clients.email,
		phone: t.clients.phone,
		kvk: t.clients.kvk,
		vatId: t.clients.vatId,
		paymentTermDays: t.clients.paymentTermDays
	});

	/** Putting the question away: back to choosing. */
	const back = () => goto(`/contacts/${data.id}/merge`, { replace: true, reset: false });
</script>

<svelte:head>
	<title>{m.title} – Stuiver</title>
</svelte:head>

<a class="back" href="/contacts/{data.id}">{data.name}</a>
<h1>{m.title}</h1>

<form class="form" method="GET">
	<div class="group">
		{#if live}
			<!-- "Andersom" leads to this same screen for the other contact: a new choice there. -->
			{#key data.id}
				<ClientPicker
					clients={choices}
					name="with"
					label={m.with(data.name)}
					value={untrack(() => asked) ?? ''}
					error={asked !== null && !other ? t.invoices.invalid.client : undefined}
				/>
			{/key}
		{:else}
			<div class="field">
				<label for="with">{m.with(data.name)}</label>
				<select id="with" name="with" value={asked ?? ''} required>
					<option value="" disabled>{m.choose}</option>
					{#each choices as one (one.id)}
						<option value={String(one.id)}>{one.name}</option>
					{/each}
				</select>
			</div>
		{/if}
		<button class="button">{m.next}</button>
	</div>
</form>

{#snippet question(gone: NonNullable<typeof other>)}
	<p>{moved ? m.moves(moved, data.name) : m.nothingMoves}</p>
	{#if gone.moved.invoices > 0}<p>{m.issuedKept}</p>{/if}
	{#if gone.dropped.length > 0}
		<div>
			<p>{m.dropped}</p>
			<ul>
				{#each gone.dropped as one (one.field)}
					<li>{detail[one.field]}: {one.value}</li>
				{/each}
			</ul>
		</div>
	{/if}
	<p><strong>{m.removed(gone.name)}</strong></p>
	<form class="answers" method="POST">
		<a class="button quiet instead" href="/contacts/{gone.id}/merge?with={data.id}">{m.swap}</a>
		<a class="button quiet" href="/contacts/{data.id}">{t.cancel}</a>
		<input type="hidden" name="with" value={gone.id} />
		<button class="button danger sure">{m.confirm}</button>
	</form>
{/snippet}

{#if other}
	{#if live}
		<Question tone="serious" title={m.question(other.name, data.name)} onclose={back}>
			{@render question(other)}
		</Question>
	{:else}
		<section class="card">
			<h2>{m.question(other.name, data.name)}</h2>
			{@render question(other)}
		</section>
	{/if}
{/if}

<style>
	.back {
		overflow-wrap: anywhere;
	}
	.field {
		display: grid;
		justify-items: start;
		gap: 6px;
	}
	label {
		font-weight: 600;
	}
	select {
		appearance: none;
		width: 100%;
		max-width: 24rem;
		min-height: var(--tap);
		padding: 0 38px 0 14px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background-color: var(--surface);
		background-image: var(--select-arrow);
		background-repeat: no-repeat;
		background-position: right 10px center;
		background-size: 22px;
		color: var(--ink);
		font: inherit;
	}
	.group .button {
		justify-self: start;
	}
	section {
		display: grid;
		gap: 12px;
		overflow-wrap: anywhere;
	}
	section .answers {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}
	ul {
		margin: 0;
		padding-left: 20px;
	}
</style>
