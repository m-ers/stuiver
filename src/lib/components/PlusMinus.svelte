<script lang="ts">
	import { pageTexts } from '#lib/i18n/page.ts';
	import { turnSign } from '#lib/money.ts';

	/*
	  The number keys of an iPhone have no minus, which a discount or a refund needs. On a touch
	  screen this button stands in the field it comes right after, at the left edge, and puts
	  the minus there or takes it away. Whoever shows it puts the two in one place.
	*/
	const t = $derived(pageTexts());

	function turn({ currentTarget }: { currentTarget: HTMLButtonElement }) {
		const field = currentTarget.previousElementSibling as HTMLInputElement;
		const empty = field.value.trim() === '';
		field.value = turnSign(field.value);
		// The form follows what is typed, so it is told as if this was.
		field.dispatchEvent(new Event('input', { bubbles: true }));
		if (!empty) return;
		// The amount is still to come, behind the minus.
		field.focus();
		field.setSelectionRange(1, 1);
	}
</script>

<!-- Pressing it leaves the keyboard where it is. -->
<button
	type="button"
	class="plus-minus"
	aria-label={t.plusOrMinus}
	onmousedown={(event) => event.preventDefault()}
	onclick={turn}
>
	±
</button>

<style>
	button {
		display: none;
		place-items: center start;
		width: 40px;
		padding: 0 0 0 9px;
		border: 0;
		border-radius: var(--radius);
		background: none;
		color: var(--muted);
		font: inherit;
		font-size: 1.25rem;
		cursor: pointer;
	}
	@media (pointer: coarse) {
		button {
			display: grid;
		}
		/* The button is named too, to weigh more than the padding a form gives its fields. */
		:global(.field input:has(+ button.plus-minus)) {
			padding-left: 26px;
		}
	}
</style>
