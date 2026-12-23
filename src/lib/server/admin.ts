import type Database from 'better-sqlite3';
import { hashPassword, verifyPassword } from './password.ts';

/** False on a fresh installation, until the first password has been chosen. */
export function hasAdmin(db: Database.Database): boolean {
	return db.prepare('SELECT 1 FROM admin WHERE id = 1').get() !== undefined;
}

/** Replaces the existing password. Does nothing when no password has been chosen yet. */
export async function changeAdminPassword(db: Database.Database, password: string): Promise<void> {
	const passwordHash = await hashPassword(password);
	db.prepare('UPDATE admin SET password_hash = ?, updated_at = ? WHERE id = 1').run(
		passwordHash,
		new Date().toISOString()
	);
}

/**
 * Sets the very first password. Returns false, and changes nothing, when a password
 * already exists: the welcome screen must never be able to replace it.
 */
export async function createAdmin(db: Database.Database, password: string): Promise<boolean> {
	const passwordHash = await hashPassword(password);
	const result = db
		.prepare('INSERT OR IGNORE INTO admin (id, password_hash, updated_at) VALUES (1, ?, ?)')
		.run(passwordHash, new Date().toISOString());
	return result.changes === 1;
}

export async function checkAdminPassword(
	db: Database.Database,
	password: string
): Promise<boolean> {
	const row = db.prepare('SELECT password_hash FROM admin WHERE id = 1').get() as
		{ password_hash: string } | undefined;
	if (!row) return false;
	return verifyPassword(password, row.password_hash);
}
