import { tick } from 'svelte';

/**
 * After a form was sent: brings what the answer says into view. With a mistake that is
 * the first field to change, which also gets the focus; otherwise the message.
 */
export async function showOutcome() {
	await tick();
	const wrong = document.querySelector<HTMLElement>(
		'main form [aria-invalid="true"], main form .error'
	);
	const target = wrong ?? document.querySelector<HTMLElement>('main .notice');
	if (!target) return;
	// A message under a group of choices or lines has no focus of its own: its first field has.
	const field = target.matches('input, select, textarea')
		? target
		: target
				.closest('.field, fieldset, section')
				?.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea');
	if (wrong) field?.focus({ preventScroll: true });
	// In the middle of the screen, clear of the bar above and the menu below.
	(target.closest('.field, .picker') ?? target).scrollIntoView({ block: 'center' });
}
