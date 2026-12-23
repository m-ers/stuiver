<script lang="ts">
	import type { Rich } from '#lib/i18n/rich.ts';

	// Shows a translated sentence that has pieces of code in it.
	let { text }: { text: Rich } = $props();
</script>

{#each text as piece, index (index)}
	{#if typeof piece === 'string'}{piece}{:else}<code>{piece.code}</code>{/if}
{/each}
