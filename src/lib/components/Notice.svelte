<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		kind: 'good' | 'serious' | 'warn';
		children: Snippet;
	};
	let { kind, children }: Props = $props();
</script>

<!-- An icon and words together, so the meaning never depends on colour alone. -->
<div class="notice {kind}" role={kind === 'serious' ? 'alert' : 'status'}>
	<svg
		viewBox="0 0 22 22"
		fill="none"
		stroke="currentColor"
		stroke-width="1.8"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		{#if kind === 'good'}
			<circle cx="11" cy="11" r="9" />
			<path d="m6.8 11.4 2.8 2.8 5.6-6" />
		{:else if kind === 'serious'}
			<circle cx="11" cy="11" r="9" />
			<path d="M11 6.2v6M11 15.4v.4" />
		{:else}
			<path d="M11 2.8 20 18.6H2Z" />
			<path d="M11 9v4.4M11 15.8v.3" />
		{/if}
	</svg>
	<div>{@render children()}</div>
</div>
