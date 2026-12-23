<script lang="ts">
	import type { ReceiptType } from '#lib/cost.ts';

	/*
	  The receipt itself, on the page. A photo is shown as it is; a PDF in the viewer of the
	  browser. A phone shows only the first page of a PDF in a frame and cannot be scrolled
	  through it, so there the frame is left out and the PDF is opened with its link.
	*/
	let { src, type, label }: { src: string; type: ReceiptType; label: string } = $props();
</script>

{#if type === 'application/pdf'}
	<!-- The viewer opens without its column of small pages, at the width of the frame. -->
	<iframe src="{src}#navpanes=0&view=FitH" title={label}></iframe>
{:else}
	<a href={src} target="_blank" rel="noopener">
		<img {src} alt={label} />
	</a>
{/if}

<style>
	a {
		justify-self: start;
		display: block;
	}
	img,
	iframe {
		display: block;
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
		background: var(--surface);
	}
	img {
		max-width: 100%;
		max-height: calc(100vh - 110px);
	}
	iframe {
		width: 100%;
		height: calc(100vh - 110px);
		min-height: 28rem;
	}
	@media (max-width: 599px) {
		iframe {
			display: none;
		}
	}
</style>
