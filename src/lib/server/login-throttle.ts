import type { Texts } from '../i18n/index.ts';

/**
 * Slows down password guessing. Every sender (the address a request comes from) gets a
 * few free mistakes; after that each further mistake blocks that sender for twice as
 * long as the one before. The mistakes of one device do not lock out another.
 * A looser limit for all senders together stops guessing from many addresses at once.
 *
 * An attempt is counted when it starts, before the password is checked. Attempts that
 * arrive at the same moment can therefore not slip past the limit together.
 */
export type LoginThrottle = {
	/** Counts an attempt by this sender. Returns 0 when it may go ahead, otherwise the milliseconds to wait. */
	begin(sender: string, now: number): number;
	/** The attempt was wrong. Returns the milliseconds this sender now has to wait; 0 means "try again". */
	fail(sender: string, now: number): number;
	/** The attempt was right: the mistakes of this sender are forgotten. */
	succeed(sender: string): void;
};

type Sender = { attempts: number; blockedUntil: number; lastAttempt: number };

export function createLoginThrottle({
	freeAttempts = 5,
	firstBlockMs = 30_000,
	longestBlockMs = 15 * 60_000,
	// All senders together: after this many wrong attempts within the window, everyone waits.
	sharedAttempts = 50,
	sharedWindowMs = 15 * 60_000,
	// A sender that stays away this long starts with a clean slate.
	forgetAfterMs = 60 * 60_000
} = {}): LoginThrottle {
	const senders = new Map<string, Sender>();
	// The moments of the attempts, by anyone, that did not turn out right.
	let recent: number[] = [];

	const blockFor = (attempts: number) =>
		attempts < freeAttempts
			? 0
			: Math.min(longestBlockMs, firstBlockMs * 2 ** (attempts - freeAttempts));

	return {
		begin(sender, now) {
			recent = recent.filter((moment) => now - moment < sharedWindowMs);
			for (const [key, state] of senders) {
				if (state.blockedUntil <= now && now - state.lastAttempt >= forgetAfterMs) {
					senders.delete(key);
				}
			}

			const state = senders.get(sender) ?? { attempts: 0, blockedUntil: 0, lastAttempt: now };
			const sharedWait = recent.length >= sharedAttempts ? recent[0]! + sharedWindowMs - now : 0;
			const wait = Math.max(state.blockedUntil - now, sharedWait);
			if (wait > 0) return wait;

			state.attempts++;
			state.lastAttempt = now;
			state.blockedUntil = now + blockFor(state.attempts);
			senders.set(sender, state);
			recent.push(now);
			return 0;
		},
		fail(sender, now) {
			const state = senders.get(sender);
			if (!state) return 0;
			// The wait starts when the answer is given, not when the attempt began.
			const block = blockFor(state.attempts);
			state.blockedUntil = now + block;
			return block;
		},
		succeed(sender) {
			const state = senders.get(sender);
			if (!state) return;
			senders.delete(sender);
			const index = recent.lastIndexOf(state.lastAttempt);
			if (index >= 0) recent.splice(index, 1);
		}
	};
}

export const loginThrottle = createLoginThrottle();

/** The address a request comes from. One shared name when the server cannot tell. */
export function senderOf(getClientAddress: () => string): string {
	try {
		return getClientAddress();
	} catch {
		return 'unknown';
	}
}

/** Says how long to wait: in seconds under a minute, otherwise in minutes, rounded up. */
export function waitMessage(waitMs: number, t: Texts): string {
	const seconds = Math.ceil(waitMs / 1000);
	if (seconds < 60) return t.tryAgainIn.seconds(seconds);
	return t.tryAgainIn.minutes(Math.ceil(seconds / 60));
}
