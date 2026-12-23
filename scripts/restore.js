#!/usr/bin/env node
// Puts a backup into an empty installation. Stop Stuiver first; the README has the steps.
//
//   docker compose run --rm stuiver node scripts/restore.js /data/restore.db
//
// It never replaces bookkeeping: an installation with an account or anything else in it is
// refused, and there is no option to override that. The backup file itself is not changed.
import Database from 'better-sqlite3';
import {
	chmodSync,
	closeSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	openSync,
	readdirSync,
	readSync,
	renameSync,
	rmSync,
	statSync
} from 'node:fs';
import { join, resolve } from 'node:path';

const dataDir = resolve(process.env.DATA_DIR ?? './data');
const target = join(dataDir, 'stuiver.db');
const draft = join(dataDir, 'stuiver.db.restoring');

/** A reason to stop that is explained to whoever runs the command. */
class Refusal extends Error {}

function tablesOf(db) {
	return db
		.prepare(
			`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
			 AND name NOT IN ('schema_migrations', 'session')`
		)
		.pluck()
		.all();
}

const isEmpty = (db) =>
	tablesOf(db).every((table) => db.prepare(`SELECT 1 FROM "${table}" LIMIT 1`).get() === undefined);

// Refuses when the database that is there holds anything, or is in use.
function checkTarget() {
	if (!existsSync(target)) return;
	const db = new Database(target);
	try {
		db.pragma('busy_timeout = 1000');
		// Only granted when nobody else has the database open, so not while Stuiver runs.
		db.pragma('locking_mode = EXCLUSIVE');
		db.exec('BEGIN EXCLUSIVE');
		const empty = isEmpty(db);
		db.exec('ROLLBACK');
		if (!empty) {
			throw new Refusal(
				`This installation is not empty: ${target} holds bookkeeping or an account.\n` +
					'Nothing was changed. Move the data folder aside and start with an empty one.'
			);
		}
	} catch (error) {
		if (error.code?.startsWith('SQLITE_BUSY')) {
			throw new Refusal('Stuiver is still running. Stop it first: docker compose down');
		}
		if (error.code?.startsWith('SQLITE_')) {
			throw new Refusal(`${target} cannot be read (${error.message}). Nothing was changed.`);
		}
		throw error;
	} finally {
		db.close();
	}
}

// Bytes 18 and 19 of the file say how changes are written: 2 means that the newest ones go
// to a second file, the "-wal". A backup of Stuiver is one whole file and says 1.
function isLiveDatabase(file) {
	const header = Buffer.alloc(20);
	const handle = openSync(file, 'r');
	try {
		readSync(handle, header, 0, header.length, 0);
	} finally {
		closeSync(handle);
	}
	return (
		header.toString('latin1', 0, 15) === 'SQLite format 3' && (header[18] === 2 || header[19] === 2)
	);
}

// A copy for the backup that is already there may hold something the restored file does
// not. It gets another name, so that Stuiver does not write over it.
function setCopyAside() {
	const copy = join(dataDir, 'backup', 'stuiver.db');
	if (!existsSync(copy)) return;
	const moment = new Date().toISOString().replace(/[:.]/g, '-');
	const kept = join(dataDir, 'backup', `stuiver-kept-${moment}.db`);
	renameSync(copy, kept);
	console.log(`The copy that was in data/backup is kept as ${kept}.`);
}

// The numbers of the database changes this version of Stuiver knows.
function knownVersions() {
	const folder = new URL('../src/lib/server/migrations/', import.meta.url);
	return new Set(
		readdirSync(folder)
			.filter((name) => name.endsWith('.sql'))
			.map((name) => Number(name.slice(0, 4)))
	);
}

// Checks the copy of the backup, so that the file that was handed in is never opened.
function checkBackup(file) {
	const notOurs = () => new Refusal(`${file} is not a backup of Stuiver, or it is damaged.`);
	const db = new Database(draft);
	try {
		if (db.pragma('integrity_check', { simple: true }) !== 'ok') throw notOurs();
		if (db.pragma('foreign_key_check').length > 0) throw notOurs();
		const versions = db.prepare('SELECT version FROM schema_migrations').pluck().all();
		const known = knownVersions();
		if (versions.some((version) => !known.has(version))) {
			throw new Refusal(
				'This backup was made by a newer version of Stuiver. Update Stuiver first ' +
					'(docker compose pull) and try again.'
			);
		}
		if (!db.prepare('SELECT 1 FROM admin WHERE id = 1').get()) {
			throw new Refusal(`${file} holds no account: it is a backup of an unused installation.`);
		}
		// A device that was signed in when the backup was made is not signed in again.
		db.prepare('DELETE FROM session').run();
	} catch (error) {
		if (error.code?.startsWith('SQLITE_')) throw notOurs();
		throw error;
	} finally {
		db.close();
	}
}

function restore(file) {
	if (!existsSync(file) || !statSync(file).isFile()) {
		throw new Refusal(`There is no file at ${file}.`);
	}
	// Also without the -wal file next to it: copied on its own it looks fine but is old.
	if (isLiveDatabase(file)) {
		throw new Refusal(
			`${file} is the database Stuiver works in (stuiver.db), not a backup: the newest ` +
				'changes may be missing.\nUse a downloaded backup, or the copy in data/backup.'
		);
	}
	mkdirSync(dataDir, { recursive: true });
	checkTarget();

	const removeDraft = () => {
		for (const end of ['', '-wal', '-shm', '-journal']) rmSync(draft + end, { force: true });
	};
	removeDraft();
	try {
		copyFileSync(file, draft);
		chmodSync(draft, 0o600);
		checkBackup(file);
		// What belonged to the empty database must not be applied to the restored one.
		for (const end of ['-wal', '-shm', '-journal']) rmSync(target + end, { force: true });
		setCopyAside();
		renameSync(draft, target);
	} finally {
		removeDraft();
	}
}

// Run as root, continue as the owner of the data folder, as reset-password.js does.
if (process.getuid?.() === 0 && existsSync(dataDir) && statSync(dataDir).uid !== 0) {
	const owner = statSync(dataDir);
	process.setgid(owner.gid);
	process.setuid(owner.uid);
}

const [file, ...rest] = process.argv.slice(2);
if (!file || rest.length > 0) {
	console.error('Give the backup file: node scripts/restore.js /data/restore.db');
	process.exit(1);
}
try {
	restore(resolve(file));
} catch (error) {
	if (!(error instanceof Refusal) && error.code !== 'EACCES') throw error;
	console.error(error.message);
	process.exit(1);
}
console.log('The backup is restored. Start Stuiver: docker compose up -d');
console.log('Sign in with the password that belongs to the backup.');
