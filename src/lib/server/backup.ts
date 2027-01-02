import Database from 'better-sqlite3';
import { createReadStream, fstatSync, mkdtempSync, openSync, readdirSync, rmSync } from 'node:fs';
import type { ReadStream } from 'node:fs';
import { join } from 'node:path';
import { copyTo } from './snapshot.ts';

const PREFIX = 'download-';

/**
 * The whole database as one file, to download. It is written in full by SQLite itself, so
 * it is complete also while Stuiver is in use. Signed-in browsers are left out: a backup
 * that is put back later must not sign an old device in again.
 *
 * The file is handed over as a stream and is already taken out of the folder: it is gone
 * once it has been read, or once the download is broken off.
 */
export function backupFile(
	db: Database.Database,
	dataDir: string
): { size: number; stream: ReadStream } {
	// Inside the data folder, so the bookkeeping is never written anywhere else.
	const folder = mkdtempSync(join(dataDir, PREFIX));
	try {
		const file = join(folder, 'stuiver.db');
		copyTo(db, file);
		const copy = new Database(file);
		try {
			// Overwrites what is deleted, so nothing of the sessions stays behind in the file.
			copy.pragma('secure_delete = ON');
			copy.prepare('DELETE FROM session').run();
		} finally {
			copy.close();
		}
		const fd = openSync(file, 'r');
		return { size: fstatSync(fd).size, stream: createReadStream(file, { fd }) };
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

/** Removes what is left when Stuiver was stopped while it was writing a download. */
export function removeUnfinishedBackups(dataDir: string): void {
	for (const entry of readdirSync(dataDir, { withFileTypes: true })) {
		if (entry.isDirectory() && /^download-[A-Za-z0-9]{6}$/.test(entry.name)) {
			rmSync(join(dataDir, entry.name), { recursive: true, force: true });
		}
	}
}
