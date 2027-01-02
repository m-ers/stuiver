<script lang="ts">
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { TypedWork } from '#lib/typed-work.svelte.ts';
	import Notice from './Notice.svelte';
	import Question from './Question.svelte';

	/* What there is to say about a form that is not saved: that sending it failed, and the
	   question before it is left. See typed-work.svelte.ts. */
	let { work }: { work: TypedWork } = $props();
	const t = $derived(pageTexts());
</script>

{#if work.notSent}
	<Notice kind="serious">
		<p {@attach (node) => node.scrollIntoView({ block: 'center' })}>{t.notSent}</p>
	</Notice>
{/if}
<!-- A pop-up says a moment later that it was closed. By then the next question can be there, so
     each one is its own and only puts away itself. -->
{#each work.leave ? [work.leave] : [] as leave (leave)}
	{const stay = () => work.stay(leave)}
	<Question tone="caution" title={t.leave.title} onclose={stay}>
		<p>{t.leave.lost}</p>
		<div class="answers">
			<button type="button" class="button quiet" onclick={stay}>{t.leave.stay}</button>
			<button type="button" class="button caution" onclick={leave}>{t.leave.confirm}</button>
		</div>
	</Question>
{/each}
