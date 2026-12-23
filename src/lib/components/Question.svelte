<script lang="ts">
	import { TriangleAlert } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	/*
	  A question in a pop-up, asked before something happens that needs care (orange) or
	  cannot be undone (red). Escape, Enter and a click next to it put the question away:
	  going back is the safe answer, so no button is marked as chosen.
	  Inside it go the explanation and a row of buttons with class "answers".
	*/
	type Props = {
		tone: 'caution' | 'serious';
		title: string;
		onclose: () => void;
		children: Snippet;
	};
	let { tone, title, onclose, children }: Props = $props();
	const id = $props.id();

	function popUp(dialog: HTMLDialogElement) {
		dialog.showModal();
		// The pop-up itself gets the keyboard, not one of its buttons.
		dialog.focus();
	}
</script>

<dialog
	class={tone}
	aria-labelledby="{id}-title"
	tabindex="-1"
	{@attach popUp}
	{onclose}
	onkeydown={(event) => {
		if (event.key === 'Enter' && event.target === event.currentTarget) {
			event.preventDefault();
			event.currentTarget.close();
		}
	}}
	onclick={(event) => {
		if (event.target === event.currentTarget) event.currentTarget.close();
	}}
>
	<div class="question">
		<h2 id="{id}-title">
			<span class="sign"><TriangleAlert size={20} aria-hidden="true" /></span>
			{title}
		</h2>
		{@render children()}
	</div>
</dialog>

<style>
	dialog {
		width: min(40rem, calc(100% - 32px));
		padding: 0;
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
		background: var(--surface);
		color: var(--ink);
		box-shadow: 0 16px 48px rgb(0 0 0 / 0.18);
	}
	/* The title stands on a wash of the colour, behind a sign in it. */
	dialog.caution {
		--tone: var(--warn);
		--tone-wash: var(--warn-wash);
	}
	dialog.serious {
		--tone: var(--serious);
		--tone-wash: var(--serious-wash);
	}
	dialog:focus {
		outline: none;
	}
	dialog::backdrop {
		background: rgb(10 20 22 / 0.45);
	}
	.question {
		display: grid;
		gap: 12px;
		padding: 24px;
	}
	h2 {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: -24px -24px 4px;
		padding: 16px 24px;
		background: var(--tone-wash);
		border-bottom: 1px solid color-mix(in srgb, var(--tone) 18%, transparent);
	}
	.sign {
		flex: none;
		display: grid;
		color: var(--tone);
	}
	.question :global(.answers) {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 10px;
		margin-top: 8px;
	}
	/* An answer that leads somewhere else stands apart, at the other end. */
	.question :global(.answers .instead) {
		margin-right: auto;
	}
</style>
