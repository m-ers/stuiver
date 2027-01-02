import { createHash, randomBytes } from 'node:crypto';
import type Database from 'better-sqlite3';
import { diskProblem } from './disk.ts';

export const SESSION_COOKIE = 'stuiver_session';

/** You stay signed in on a device until you have not used it for this long. */
export const SESSION_LIFETIME_SECONDS = 30 * 24 * 60 * 60;

// The stored "last seen" time is refreshed at most this often, to avoid a write on every click.
const REFRESH_AFTER_SECONDS = 60 * 60;

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

// Reading has to go on when the disk is full or cannot be written. What is only kept up to
// date here is then left as it was. Returns whether it was stored.
function storeIfPossible(write: () => void): boolean {
	try {
		write();
		return true;
	} catch (error) {
		if (!diskProblem(error)) throw error;
		return false;
	}
}

/** Starts a session and returns the secret value for the browser's cookie. */
export function createSession(db: Database.Database, now: number): string {
	const token = randomBytes(32).toString('base64url');
	db.prepare(
		'INSERT INTO session (token_hash, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?)'
	).run(hash(token), now, now, now + SESSION_LIFETIME_SECONDS);
	return token;
}

/**
 * What a cookie value is worth: nothing, a session, or a session whose thirty days
 * were just renewed. In that last case the browser's cookie has to be renewed as well.
 */
export type SessionCheck = 'none' | 'valid' | 'renewed';

export function validateSession(db: Database.Database, token: string, now: number): SessionCheck {
	const tokenHash = hash(token);
	const row = db
		.prepare('SELECT last_seen_at, expires_at FROM session WHERE token_hash = ?')
		.get(tokenHash) as { last_seen_at: number; expires_at: number } | undefined;
	if (!row) return 'none';
	if (row.expires_at <= now) {
		storeIfPossible(() => db.prepare('DELETE FROM session WHERE token_hash = ?').run(tokenHash));
		return 'none';
	}
	if (now - row.last_seen_at >= REFRESH_AFTER_SECONDS) {
		const renewed = storeIfPossible(() =>
			db
				.prepare('UPDATE session SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?')
				.run(now, now + SESSION_LIFETIME_SECONDS, tokenHash)
		);
		return renewed ? 'renewed' : 'valid';
	}
	return 'valid';
}

export function deleteSession(db: Database.Database, token: string): void {
	db.prepare('DELETE FROM session WHERE token_hash = ?').run(hash(token));
}

/** Signs out every device, optionally except the one that holds `keepToken`. */
export function deleteOtherSessions(db: Database.Database, keepToken?: string): void {
	if (keepToken) {
		db.prepare('DELETE FROM session WHERE token_hash <> ?').run(hash(keepToken));
	} else {
		db.prepare('DELETE FROM session').run();
	}
}

export function deleteExpiredSessions(db: Database.Database, now: number): void {
	storeIfPossible(() => db.prepare('DELETE FROM session WHERE expires_at <= ?').run(now));
}
