import type Database from 'better-sqlite3';
import { mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A copy of the database that is safe to back up. The live files (stuiver.db and
 * stuiver.db-wal) change while Stuiver runs, so a backup program can catch them halfway
 * through a change. This copy is written completely and only then moved into place:
 * whenever a backup program reads it, it is whole.
 */
export const SNAPSHOT_PATH = ['backup', 'stuiver.db'] as const;

export function writeSnapshot(db: Database.Database, dataDir: string): string {
	const file = join(dataDir, ...SNAPSHOT_PATH);
	mkdirSync(join(file, '..'), { recursive: true });
	const draft = `${file}.new`;
	rmSync(draft, { force: true });
	db.prepare('VACUUM INTO ?').run(draft);
	renameSync(draft, file);
	return file;
}

// Changes whenever anything in the database changes, through this server or from outside.
const changeMark = (db: Database.Database) =>
	`${db.pragma('data_version', { simple: true })}:${db.prepare('SELECT total_changes()').pluck().get()}`;

const lastMark = new WeakMap<Database.Database, string>();

/** Writes a new copy when something changed since the last one. Returns whether it did. */
export function refreshSnapshot(db: Database.Database, dataDir: string): boolean {
	const mark = changeMark(db);
	if (lastMark.get(db) === mark) return false;
	writeSnapshot(db, dataDir);
	lastMark.set(db, mark);
	return true;
}
