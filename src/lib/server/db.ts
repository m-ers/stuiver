import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { migrate } from './migrate.ts';
import { migrations } from './migrations/index.ts';
import { refreshSnapshot } from './snapshot.ts';

/** Everything Stuiver stores lives in this one folder: back it up and you have it all. */
export const dataDir = resolve(process.env.DATA_DIR ?? './data');

let db: Database.Database | undefined;

/** The database, opened and brought up to date on first use. */
export function getDb(): Database.Database {
	db ??= openDatabase(join(dataDir, 'stuiver.db'));
	return db;
}

export function openDatabase(file: string): Database.Database {
	if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
	const database = new Database(file);
	// WAL keeps the file consistent if the server stops halfway through a write.
	database.pragma('journal_mode = WAL');
	database.pragma('foreign_keys = ON');
	// Makes "INSERT OR REPLACE" fire the triggers that keep issued invoices and their PDFs
	// from being deleted, so there is no way around them.
	database.pragma('recursive_triggers = ON');
	database.pragma('busy_timeout = 5000');
	migrate(database, migrations);
	return database;
}

export function closeDb(): void {
	db?.close();
	db = undefined;
}

function snapshot(): void {
	try {
		refreshSnapshot(getDb(), dataDir);
	} catch (error) {
		console.error('Stuiver could not write the copy for the backup.', error);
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
