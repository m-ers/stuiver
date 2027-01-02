import Database from 'better-sqlite3';
import { mkdirSync, renameSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { diskProblem, type DiskProblem } from './disk.ts';
import { migrate } from './migrate.ts';
import { migrations } from './migrations/index.ts';
import { compareSnapshot, draftCopy, refreshSnapshot } from './snapshot.ts';

/** Everything Stuiver stores lives in this one folder: back it up and you have it all. */
export const dataDir = resolve(process.env.DATA_DIR ?? './data');

let db: Database.Database | undefined;

/** The database, opened and brought up to date on first use. */
export function getDb(): Database.Database {
	db ??= openDatabase(join(dataDir, 'stuiver.db'));
	return db;
}

/**
 * A new version of Stuiver may change the tables. Before it does, the database is copied
 * as it is, so there is something to go back to when an update goes wrong.
 *
 * A copy from an earlier try is replaced. Each migration is one transaction, so a database
 * that is still at this version is exactly the one from before the upgrade, with everything
 * that was added since that earlier try.
 */
function keepBeforeUpgrade(database: Database.Database, dir: string): void {
	const known = database.prepare("SELECT 1 FROM sqlite_master WHERE name = 'schema_migrations'");
	if (!known.get()) return;
	const applied = database.prepare('SELECT version FROM schema_migrations').pluck();
	const done = new Set(applied.all() as number[]);
	if (done.size === 0 || migrations.every((migration) => done.has(migration.version))) return;
	const copy = join(dir, 'backup', `stuiver-before-upgrade-${Math.max(...done)}.db`);
	// Written under another name first: a copy that was broken off must not pass for one.
	renameSync(draftCopy(database, copy), copy);
}

export function openDatabase(file: string): Database.Database {
	if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
	const database = new Database(file);
	// WAL keeps the file consistent if the server stops halfway through a write. FULL has each
	// change on the disk before it counts as saved: without it a power cut can undo the last
	// ones, and the number of an invoice that was already sent would be given out again.
	database.pragma('journal_mode = WAL');
	database.pragma('synchronous = FULL');
	database.pragma('foreign_keys = ON');
	// Makes "INSERT OR REPLACE" fire the triggers that keep issued invoices and their PDFs
	// from being deleted, so there is no way around them.
	database.pragma('recursive_triggers = ON');
	database.pragma('busy_timeout = 5000');
	if (file !== ':memory:') {
		compareSnapshot(database, dirname(file));
		keepBeforeUpgrade(database, dirname(file));
	}
	migrate(database, migrations);
	return database;
}

export function closeDb(): void {
	db?.close();
	db = undefined;
}

/** How the copy for the backup is doing: when it was last up to date, and what is wrong now. */
export type SnapshotState = { at?: Date; problem?: DiskProblem | 'unknown' };

let state: SnapshotState = {};

export const snapshotState = (): SnapshotState => state;

function snapshot(): void {
	try {
		const written = refreshSnapshot(getDb(), dataDir);
		// Nothing written, and nothing before either: an unused installation that leaves the
		// copy of another one alone. Otherwise nothing had changed, and the copy is up to date.
		if (written || state.at) state = { at: new Date() };
	} catch (error) {
		console.error('Stuiver could not write the copy for the backup.', error);
		state = { at: state.at, problem: diskProblem(error) ?? 'unknown' };
	}
}

/**
 * Keeps the copy for the backup (see snapshot.ts) up to date while the server runs.
 * When the server stops, the copy is refreshed once more and the database is closed.
 */
export function keepSnapshotFresh(everyMs = 15 * 60_000): void {
	snapshot();
	setInterval(snapshot, everyMs).unref();
	process.once('sveltekit:shutdown', () => {
		snapshot();
		closeDb();
	});
}
