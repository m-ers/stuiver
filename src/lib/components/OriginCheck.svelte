<script lang="ts">
	import { pageTexts } from '#lib/i18n/page.ts';
	import Notice from './Notice.svelte';
	import Rich from './Rich.svelte';

	/**
	 * Signing in only works when the address in the browser is the address Stuiver was
	 * told about (ORIGIN in compose.yaml). When they differ, say so here instead of
	 * letting the form fail without an explanation.
	 */
	let { configuredOrigin }: { configuredOrigin: string } = $props();
	const t = $derived(pageTexts());

	let actualOrigin = $state('');
	$effect(() => {
		actualOrigin = window.location.origin;
	});
</script>

{#if actualOrigin && actualOrigin !== configuredOrigin}
	<Notice kind="warn">
		<p><strong>{t.originCheck.title}</strong></p>
		<p><Rich text={t.originCheck.explanation(configuredOrigin, actualOrigin)} /></p>
	</Notice>
{/if}
