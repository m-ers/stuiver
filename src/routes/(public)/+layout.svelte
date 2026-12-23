<script lang="ts">
	import Mark from '#lib/components/Mark.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<div class="door">
	<header>
		<Mark size={56} />
		<p class="name">Stuiver</p>
	</header>
	<main>
		{@render children()}
	</main>
</div>

<style>
	.door {
		min-height: 100dvh;
		max-width: 24rem;
		margin: 0 auto;
		padding: clamp(28px, 9vh, 88px) 20px calc(28px + env(safe-area-inset-bottom));
		display: grid;
		align-content: start;
		gap: 28px;
	}
	header {
		display: flex;
		align-items: center;
		gap: 14px;
	}
	.name {
		font-size: 2.25rem;
		line-height: 1;
		font-weight: 800;
		letter-spacing: -0.03em;
	}
	main {
		display: grid;
		gap: 20px;
		align-content: start;
	}
</style>
