import { tick } from 'svelte';
import { enhance } from '$app/forms';
import { beforeNavigate, goto } from '$app/navigation';
import { contentOf } from './form-content.ts';
import { showOutcome } from './show-outcome.ts';

/*
  Keeps what was typed or photographed until it is saved. A form that is sent without an
  answer coming back, as on a train, stays as it is to try again; and leaving it half-filled
  is asked first. TypedWork.svelte shows both, and has its place above the buttons of the form.
*/

export type TypedWork = ReturnType<typeof typedWork>;

/**
 * What the form held when it was opened. An invoice that is sent with a mistake comes back as
 * a new form, which takes it over from here: what was typed in the old one is not saved yet.
 */
let handedOver: string | null = null;

/** Called while the component with the form is made. The form wears `{@attach work.form}`. */
export function typedWork({
	prepare,
	refused
}: {
	/** The last thing to do before the form is sent. With false it is not sent after all. */
	prepare?: (form: FormData) => Promise<boolean>;
	/** The server found a mistake in what was sent. */
	refused?: () => void;
} = {}) {
	let busy = $state(false);
	let notSent = $state(false);
	let leave = $state.raw<(() => void) | null>(null);
	let element: HTMLFormElement | null = null;
	let cancelLink: Node | null = null;
	let opened: string | null = null;
	/** It was saved, or the owner said to leave without. */
	let settled = false;

	const send = enhance(async ({ formData, cancel }) => {
		busy = true;
		notSent = false;
		if (prepare) {
			const ready = await prepare(formData);
			// Left in the meantime, without saving: then it is not sent either.
			if (!ready || !element) {
				cancel();
				busy = false;
				if (element) await showOutcome();
				return;
			}
		}
		return async ({ result, update }) => {
			// No answer, or one that makes no sense: everything stays where it is.
			if (result.type === 'error') notSent = true;
			// The form was left while it was on its way: a mistake in it does not bring it back.
			else if (element || result.type === 'redirect') {
				settled = result.type === 'redirect';
				// Not after a redirect: the form on the screen after this one is another.
				if (result.type === 'failure') handedOver = opened;
				await update({ reset: false });
				await tick();
				handedOver = null;
				if (result.type === 'failure') {
					refused?.();
					// The fields are inert while it is sent, and one of them gets the focus now.
					busy = false;
					await showOutcome();
				}
			}
			busy = false;
		};
	});

	function form(node: HTMLFormElement) {
		element = node;
		settled = false;
		opened = handedOver;
		// The choices in the form are made once it stands on the screen.
		if (opened === null) void tick().then(() => (opened = contentOf(new FormData(node))));
		const stop = send(node);
		return () => {
			stop?.();
			element = null;
		};
	}

	/** Worn by "Annuleren" in the form, which is an answer already: it asks nothing. */
	function cancels(node: HTMLElement) {
		cancelLink = node;
		return () => {
			cancelLink = null;
		};
	}

	beforeNavigate((navigation) => {
		if (settled || !element || opened === null) return;
		if (contentOf(new FormData(element)) === opened) return;
		if (navigation.type === 'link' && cancelLink?.contains(navigation.event.target as Node)) return;
		navigation.cancel();
		// When the tab is closed or loaded anew the browser asks by itself.
		if (navigation.type === 'leave') return;
		const { to } = navigation;
		const steps = navigation.type === 'popstate' ? navigation.delta : 0;
		leave = () => {
			leave = null;
			settled = true;
			if (steps) history.go(steps);
			else if (to) void goto(to.url);
		};
	});

	return {
		form,
		cancels,
		/** It is being sent. What is changed now would not go along, so the fields are inert. */
		get busy() {
			return busy;
		},
		/** It was sent, but no answer came back. */
		get notSent() {
			return notSent;
		},
		/** Goes where the owner was going, while that is being asked. */
		get leave() {
			return leave;
		},
		/** Puts that question away; the one after it stays. */
		stay(asked: () => void) {
			if (leave === asked) leave = null;
		}
	};
}
