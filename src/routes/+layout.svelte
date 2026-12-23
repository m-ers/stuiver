<script lang="ts">
	// The typeface is bundled with the app: nothing is fetched from elsewhere.
	import '@fontsource-variable/figtree';
	import '../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

{@render children()}
