import type Database from 'better-sqlite3';
import { nameKey } from '../plain-text.ts';

export type Migration = { version: number; name: string; sql: string };

/**
 * Brings the database up to date. Each migration runs once, in order, inside its own
 * transaction. A database that is newer than this version of Stuiver is refused, so an
 * accidental downgrade can never damage the bookkeeping.
 */
export function migrate(db: Database.Database, migrations: Migration[]): number {
	// For migrations that match names: SQLite cannot set accents aside by itself.
	db.function('name_key', { deterministic: true }, (name) => nameKey(String(name)));

	db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
		version INTEGER PRIMARY KEY,
		name TEXT NOT NULL,
		applied_at TEXT NOT NULL
	) STRICT`);

	const sorted = [...migrations].sort((a, b) => a.version - b.version);
	const known = new Set<number>();
	for (const m of sorted) {
		if (known.has(m.version)) throw new Error(`Two migrations share version ${m.version}.`);
		known.add(m.version);
	}

	const applied = new Set(
		db.prepare('SELECT version FROM schema_migrations').pluck().all() as number[]
	);
	for (const version of applied) {
		if (!known.has(version)) {
			throw new Error(
				`The database was made by a newer version of Stuiver (migration ${version} is unknown). ` +
					'Start the newer version again, or restore a backup.'
			);
		}
	}

	const record = db.prepare(
		'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
	);
	let count = 0;
	for (const m of sorted) {
		if (applied.has(m.version)) continue;
		db.transaction(() => {
			db.exec(m.sql);
			record.run(m.version, m.name, new Date().toISOString());
		})();
		count++;
	}
	return count;
}

/** Turns `0001_foundation.sql` into `{ version: 1, name: 'foundation' }`. */
export function parseMigrationFilename(path: string): { version: number; name: string } {
	const file = path.split('/').pop() ?? path;
	const match = /^(\d{4})_([a-z0-9_]+)\.sql$/.exec(file);
	if (!match) throw new Error(`Migration file "${file}" must be named like 0001_name.sql.`);
	return { version: Number(match[1]), name: match[2]! };
}
