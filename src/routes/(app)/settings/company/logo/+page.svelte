<script lang="ts">
	import { Download, Trash2, Upload } from '@lucide/svelte';
	import { onDestroy } from 'svelte';
	import { enhance } from '$app/forms';
	import InvoicePaper from '#lib/components/InvoicePaper.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { drawLogo } from '#lib/draw-logo.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { largestSize, LOGO_SIZE, MAX_LOGO_BYTES } from '#lib/logo.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());

	let drawing = $state(false);
	let saving = $state(false);
	/** Said of a file the browser cannot draw; it is not sent. */
	let unreadable = $state(false);
	/** With scripts, the invoice follows the file and the size before they are saved. */
	let scripted = $state(false);
	$effect(() => {
		scripted = true;
	});

	/** A file that was chosen and not saved yet. */
	let picked = $state<{ url: string; max: number } | null>(null);
	const max = $derived(picked?.max ?? data.logo?.max ?? LOGO_SIZE.max);
	/** As the slider stands; what was saved until it is moved. */
	let wanted = $derived(data.logo?.size ?? LOGO_SIZE.standard);
	const size = $derived(Math.min(wanted, max));
	const shown = $derived({
		...data.example,
		logo: picked ? 0 : (data.logo?.id ?? null),
		logoSize: size
	});

	function forget() {
		if (picked) URL.revokeObjectURL(picked.url);
		picked = null;
	}
	onDestroy(forget);

	/** A file that is not saved yet goes along, so the download is what is on screen. */
	async function download(event: MouseEvent) {
		const file =
			picked && document.querySelector<HTMLInputElement>('input[name="logo"]')?.files?.[0];
		if (!file) return;
		event.preventDefault();
		const body = new FormData();
		body.set('logo', file);
		body.set('size', String(size));
		const answer = await fetch('/settings/company/logo/example', { method: 'POST', body });
		if (!answer.ok) return;
		const link = document.createElement('a');
		link.href = URL.createObjectURL(await answer.blob());
		link.download = t.logo.fileName;
		link.click();
		URL.revokeObjectURL(link.href);
	}

	async function chosen(input: HTMLInputElement) {
		const file = input.files?.[0];
		unreadable = false;
		if (!file) return forget();
		drawing = true;
		try {
			const drawn = await drawLogo(file, MAX_LOGO_BYTES);
			const url = URL.createObjectURL(drawn);
			const picture = new Image();
			picture.src = url;
			await picture.decode();
			const files = new DataTransfer();
			files.items.add(drawn);
			input.files = files.files;
			forget();
			picked = { url, max: largestSize(picture.naturalWidth, picture.naturalHeight) };
		} catch {
			unreadable = true;
			input.value = '';
			forget();
		}
		drawing = false;
	}
</script>

<svelte:head>
	<title>{t.logo.title} – Stuiver</title>
</svelte:head>

<a class="back" href="/settings">{t.settings.title}</a>
<h1>{t.logo.title}</h1>

{#if unreadable}
	<Notice kind="serious"><p>{t.logo.problems.unreadable}</p></Notice>
{:else if form?.error}
	<Notice kind="serious"><p>{form.error}</p></Notice>
{/if}

<div class="editor">
	<div class="controls">
		<form
			id="logo"
			method="POST"
			action="?/save"
			enctype="multipart/form-data"
			{@attach enhance(() => {
				saving = true;
				return async ({ update }) => {
					// A reset would put the slider back where the page was opened with.
					await update({ reset: false });
					saving = false;
				};
			})}
		>
			<section class="group">
				<h2>{t.logo.logo}</h2>
				<div class="file">
					<div class="row">
						<label class={['button', 'quiet', 'pick', { busy: drawing }]}>
							<Upload size={20} aria-hidden="true" />
							{data.logo || picked ? t.logo.replace : t.logo.choose}
							<input
								type="file"
								name="logo"
								class={{ sr: scripted }}
								accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
								onchange={(event) => void chosen(event.currentTarget)}
							/>
						</label>
						{#if data.logo}
							<!-- Of another form: Enter in this one must save, not remove. -->
							<button
								class="button danger bin"
								form="remove-logo"
								aria-label={t.logo.remove}
								title={t.logo.remove}
							>
								<Trash2 size={20} aria-hidden="true" />
							</button>
						{/if}
					</div>
					<p class="muted formats">{t.logo.explained}</p>
				</div>
				{#if data.logo || picked}
					<div class="size">
						<label for="size">{t.logo.size}</label>
						{#if scripted}<span class="figures" aria-hidden="true">{size}%</span>{/if}
						<input
							id="size"
							type="range"
							name="size"
							min={LOGO_SIZE.min}
							{max}
							value={size}
							aria-valuetext="{size}%"
							oninput={(event) => (wanted = event.currentTarget.valueAsNumber)}
						/>
					</div>
				{/if}
			</section>
			<button class="button" disabled={drawing || saving}>{t.save}</button>
		</form>
		<form id="remove-logo" method="POST" action="?/remove" {@attach enhance()}></form>
	</div>

	<div class="preview">
		<InvoicePaper document={shown} logoSource={picked?.url} logoName={t.logo.current} />
		<a
			class="button quiet"
			href="/settings/company/logo/example?size={size}"
			download={t.logo.fileName}
			data-sveltekit-reload
			onclick={download}
		>
			<Download size={20} aria-hidden="true" />
			{t.logo.download}
		</a>
	</div>
</div>

<style>
	.editor {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 20px;
		align-items: start;
	}
	.preview {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		justify-items: start;
		gap: 12px;
	}
	.preview > :global(article) {
		justify-self: stretch;
	}
	/* Beside the invoice where there is room for both, above it otherwise. */
	@container page (min-width: 56rem) {
		.editor {
			grid-template-columns: 19rem minmax(0, 1fr);
		}
		.controls {
			position: sticky;
			top: calc(53px + 20px);
		}
	}
	form[id='logo'] {
		display: grid;
		justify-items: start;
		gap: 16px;
	}
	h2 {
		font-size: 1.1875rem;
	}
	.file {
		display: grid;
		gap: 6px;
		justify-items: start;
	}
	.size {
		justify-self: stretch;
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: center;
	}
	.size input {
		grid-column: 1 / -1;
		width: 100%;
		height: var(--tap);
		margin: 0;
		accent-color: var(--action);
	}
	.row {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.formats {
		font-size: 0.8125rem;
	}
	.pick {
		cursor: pointer;
	}
	.pick.busy {
		opacity: 0.6;
		pointer-events: none;
	}
	.pick:focus-within {
		outline: 2px solid var(--link);
		outline-offset: 2px;
	}
	/* Square, also on a phone, where a button in a form takes its whole width. */
	.row .bin {
		flex: none;
		width: var(--tap);
		padding: 0;
	}
</style>
