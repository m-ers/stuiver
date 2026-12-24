<script lang="ts">
	import { Upload } from '@lucide/svelte';
	import { pageTexts } from '#lib/i18n/page.ts';

	/* The empty place of a receipt: a click or the keyboard picks a file, and one can be
	   dropped on it. */
	type Props = { pick: () => void; drop: (file: File) => void };
	let { pick, drop }: Props = $props();
	const t = $derived(pageTexts());
	let over = $state(false);

	function dragged(event: DragEvent) {
		if (!event.dataTransfer?.types.includes('Files')) return;
		event.preventDefault();
		event.stopPropagation();
		over = true;
	}

	function dropped(event: DragEvent) {
		event.preventDefault();
		event.stopPropagation();
		over = false;
		const file = event.dataTransfer?.files[0];
		if (file) drop(file);
	}
</script>

<button
	type="button"
	class={['drop', { over }]}
	onclick={pick}
	ondragover={dragged}
	ondragleave={() => (over = false)}
	ondrop={dropped}
>
	<Upload size={28} aria-hidden="true" />
	<strong>{t.costs.addReceipt}</strong>
	<span class="muted">{t.costs.dropReceipt}</span>
</button>

<style>
	.drop {
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 6px;
		width: 100%;
		min-height: 9rem;
		padding: 20px;
		border: 2px dashed var(--field-edge);
		border-radius: var(--radius-card);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		text-align: center;
		cursor: pointer;
	}
	/* The strokes inside let the drag events through to the button. */
	.drop > :global(*) {
		pointer-events: none;
	}
	.drop:hover,
	.drop.over {
		border-color: var(--link);
		background: var(--good-wash);
	}
	@container page (min-width: 62rem) {
		.drop {
			min-height: 20rem;
		}
	}
</style>
