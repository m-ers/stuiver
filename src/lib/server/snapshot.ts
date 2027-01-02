import Database from 'better-sqlite3';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * A copy of the database that is safe to back up. The live files (stuiver.db and
 * stuiver.db-wal) change while Stuiver runs, so a backup program can catch them halfway
 * through a change. This copy is written completely and only then moved into place:
 * whenever a backup program reads it, it is whole.
 */
export const SNAPSHOT_PATH = ['backup', 'stuiver.db'] as const;

/** Has SQLite write the whole database, as it is now, to a file of its own. */
export function copyTo(db: Database.Database, file: string): void {
	// Made here first: when that fails the reason is known, such as a full disk, where SQLite
	// would only say that it cannot open the file.
	closeSync(openSync(file, 'w'));
	db.prepare('VACUUM INTO ?').run(file);
}

/**
 * Writes a complete copy of the database next to where it belongs, for the caller to move
 * into place. It is on the disk by then, so a power cut cannot leave half a copy there.
 */
export function draftCopy(db: Database.Database, file: string): string {
	const draft = `${file}.new`;
	mkdirSync(dirname(file), { recursive: true });
	rmSync(draft, { force: true });
	try {
		copyTo(db, draft);
		const handle = openSync(draft, 'r+');
		try {
			fsyncSync(handle);
		} finally {
			closeSync(handle);
		}
	} catch (error) {
		// Half a copy is of no use, and it takes up room that a full disk does not have.
		rmSync(draft, { force: true });
		throw error;
	}
	return draft;
}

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

// Every table but the signed-in browsers: those change all the time and are not bookkeeping.
const tablesOf = (db: Database.Database, schema: 'main' | 'copy') =>
	db
		.prepare(
			`SELECT name FROM ${schema}.sqlite_master WHERE type = 'table'
			 AND name NOT LIKE 'sqlite_%' AND name <> 'session' ORDER BY name`
		)
		.pluck()
		.all() as string[];

// Whether the copy holds exactly what the database holds: as many rows in every table, and
// each of them the same.
function holdsTheSame(file: string, db: Database.Database): boolean {
	let attached = false;
	try {
		db.prepare('ATTACH ? AS copy').run(file);
		attached = true;
		const tables = tablesOf(db, 'main');
		if (tables.join() !== tablesOf(db, 'copy').join()) return false;
		return tables.every((table) => {
			const columns = db.pragma(`main.table_info("${table}")`) as { name: string }[];
			const alike = columns.map(({ name }) => `live."${name}" IS kept."${name}"`).join(' AND ');
			return db
				.prepare(
					`SELECT (SELECT count(*) FROM main."${table}") = (SELECT count(*) FROM copy."${table}")
					 AND NOT EXISTS (SELECT 1 FROM copy."${table}" AS kept
						WHERE NOT EXISTS (SELECT 1 FROM main."${table}" AS live WHERE ${alike}))`
				)
				.pluck()
				.get();
		});
	} catch {
		// What cannot be read is not known to be the same.
		return false;
	} finally {
		if (attached) db.exec('DETACH copy');
	}
}

// The databases that were opened next to a copy that holds something else.
const besideAnother = new WeakSet<Database.Database>();

/**
 * Compares the copy that is there with the database that is opened. After Stuiver was stopped
 * they are the same. When they are not, the folder may have been put back from a backup that
 * caught stuiver.db in an old state, and the copy is then the good one: it has to be kept.
 * This is done before an upgrade changes the tables, as after that they cannot be compared.
 */
export function compareSnapshot(db: Database.Database, dataDir: string): void {
	const file = join(dataDir, ...SNAPSHOT_PATH);
	if (existsSync(file) && !holdsTheSame(file, db)) besideAnother.add(db);
}

/**
 * Writes the copy. A copy that is already there and holds something else, for example the
 * bookkeeping from before a new account was made, is not written over: it is kept under
 * another name next to it.
 */
export function writeSnapshot(db: Database.Database, dataDir: string): string {
	const file = join(dataDir, ...SNAPSHOT_PATH);
	const draft = draftCopy(db, file);
	if (existsSync(file) && (besideAnother.has(db) || !isCopyOf(file, db))) {
		const moment = new Date().toISOString().replace(/[:.]/g, '-');
		const kept = join(dirname(file), `stuiver-kept-${moment}.db`);
		renameSync(file, kept);
		console.warn(`The copy for the backup held something else than the database: kept as ${kept}.`);
	}
	renameSync(draft, file);
	besideAnother.delete(db);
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
 * Writes a new copy when something changed since the last one, or when the last one is no
 * longer there. Returns whether it did.
 *
 * An unused installation never replaces a copy that is already there: after moving only the
 * backup folder to a new server, starting Stuiver must not wipe what is to be restored.
 */
export function refreshSnapshot(db: Database.Database, dataDir: string): boolean {
	const mark = changeMark(db);
	if (existsSync(join(dataDir, ...SNAPSHOT_PATH)) && (lastMark.get(db) === mark || isUnused(db)))
		return false;
	writeSnapshot(db, dataDir);
	// New changes stand in stuiver.db-wal for a while. Moving them into stuiver.db keeps that
	// file recent too, for a backup that holds it without the -wal.
	db.pragma('wal_checkpoint(TRUNCATE)');
	lastMark.set(db, mark);
	return true;
}
