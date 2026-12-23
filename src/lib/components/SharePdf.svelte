<script lang="ts">
	import { Share2 } from '@lucide/svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { fileNameOf, offersSharing } from '#lib/share.ts';

	/** The button that hands a PDF to the share sheet. It is only there where that works. */
	let { href, revision }: { href: string; revision: number } = $props();
	const t = $derived(pageTexts());
	const source = $derived(`${href}?revision=${revision}`);

	// Fetched before the tap: a phone only opens the share sheet straight after one, and
	// waiting for the server in between can be too long.
	let file = $state.raw<File | null>(null);

	$effect(() => {
		file = null;
		if (!offersSharing(navigator, matchMedia('(pointer: coarse)').matches)) return;
		const stop = new AbortController();
		void load(source, stop.signal);
		return () => stop.abort();
	});

	async function load(url: string, signal: AbortSignal) {
		try {
			const response = await fetch(url, { signal });
			// Signed out meanwhile, the answer is the sign-in page: no button then.
			if (!response.ok || response.headers.get('Content-Type') !== 'application/pdf') return;
			const name = fileNameOf(response.headers.get('Content-Disposition'));
			const blob = await response.blob();
			file = new File([blob], name ?? 'document.pdf', { type: 'application/pdf' });
		} catch {
			// No connection: "Pdf bekijken" is still there.
		}
	}

	async function share(pdf: File) {
		try {
			await navigator.share({ files: [pdf] });
		} catch (reason) {
			// Closing the share sheet is an answer too. Anything else: download it instead.
			if (reason instanceof DOMException && reason.name === 'AbortError') return;
			const link = document.createElement('a');
			link.href = URL.createObjectURL(pdf);
			link.download = pdf.name;
			link.click();
			setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
		}
	}
</script>

{#if file}
	<button type="button" class="button quiet" onclick={() => share(file!)}>
		<Share2 size={20} aria-hidden="true" />
		{t.invoices.share}
	</button>
{/if}

<style>
	/* As tight as the other buttons above an invoice on a phone. */
	@media (max-width: 599px) {
		.button {
			padding: 0 14px;
		}
	}
</style>
