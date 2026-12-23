import Database from 'better-sqlite3';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A copy of the database that is safe to back up. The live files (stuiver.db and
 * stuiver.db-wal) change while Stuiver runs, so a backup program can catch them halfway
 * through a change. This copy is written completely and only then moved into place:
 * whenever a backup program reads it, it is whole.
 */
export const SNAPSHOT_PATH = ['backup', 'stuiver.db'] as const;

// When a database was made: the moment of its first migration. It stays with the database
// through every copy and restore, so it tells one bookkeeping from another.
const madeAt = (db: Database.Database) =>
	db.prepare('SELECT applied_at FROM schema_migrations WHERE version = 1').pluck().get();

function isCopyOf(file: string, db: Database.Database): boolean {
	try {
		const copy = new Database(file, { readonly: true, fileMustExist: true });
		try {
			return madeAt(copy) === madeAt(db);
		} finally {
			copy.close();
		}
	} catch {
		// What cannot be read is not known to be ours.
		return false;
	}
}

/**
 * Writes the copy. A copy that is already there of another database, for example of the
 * bookkeeping from before a new account was made, is not written over: it is kept under
 * another name next to it.
 */
export function writeSnapshot(db: Database.Database, dataDir: string): string {
	const file = join(dataDir, ...SNAPSHOT_PATH);
	mkdirSync(join(file, '..'), { recursive: true });
	const draft = `${file}.new`;
	rmSync(draft, { force: true });
	db.prepare('VACUUM INTO ?').run(draft);
	if (existsSync(file) && !isCopyOf(file, db)) {
		const moment = new Date().toISOString().replace(/[:.]/g, '-');
		renameSync(file, join(file, '..', `stuiver-kept-${moment}.db`));
	}
	renameSync(draft, file);
	return file;
}

// Changes whenever anything in the database changes, through this server or from outside.
const changeMark = (db: Database.Database) =>
	`${db.pragma('data_version', { simple: true })}:${db.prepare('SELECT total_changes()').pluck().get()}`;

const lastMark = new WeakMap<Database.Database, string>();

// Nobody has used this installation yet: every table is empty.
const isUnused = (db: Database.Database) =>
	(
		db
			.prepare(
				`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
				 AND name NOT IN ('schema_migrations', 'session')`
			)
			.pluck()
			.all() as string[]
	).every((table) => db.prepare(`SELECT 1 FROM "${table}" LIMIT 1`).get() === undefined);

/**
 * Writes a new copy when something changed since the last one. Returns whether it did.
 *
 * An unused installation never replaces a copy that is already there: after moving only the
 * backup folder to a new server, starting Stuiver must not wipe what is to be restored.
 */
export function refreshSnapshot(db: Database.Database, dataDir: string): boolean {
	const mark = changeMark(db);
	if (lastMark.get(db) === mark) return false;
	if (existsSync(join(dataDir, ...SNAPSHOT_PATH)) && isUnused(db)) return false;
	writeSnapshot(db, dataDir);
	lastMark.set(db, mark);
	return true;
}
