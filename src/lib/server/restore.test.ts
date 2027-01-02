import Database from 'better-sqlite3';
import { spawnSync } from 'node:child_process';
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { describe, expect, it } from 'vitest';
import { png } from '../logo-samples.ts';
import { currentLogo, currentLogoId, getLogo, setLogo } from './logo.ts';
import { createAdmin, checkAdminPassword } from './admin.ts';
import { backupFile, removeUnfinishedBackups } from './backup.ts';
import { createCost, getReceipt, listCosts } from './costs.ts';
import { openDatabase } from './db.ts';
import { migrate } from './migrate.ts';
import { migrations } from './migrations/index.ts';
import { getName, saveName } from './profile.ts';
import { createSession } from './sessions.ts';
import { refreshSnapshot, writeSnapshot } from './snapshot.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'stuiver-restore-'));
const pdf = Buffer.from('%PDF-1.4 bon');

/** An installation in use, and the backup that is downloaded from it. */
async function backup() {
	const dir = folder();
	const db = openDatabase(join(dir, 'stuiver.db'));
	await createAdmin(db, 'correct paard batterij');
	saveName(db, 'Sam');
	createSession(db, 1_800_000_000);
	createCost(
		db,
		{
			date: '2026-03-14',
			supplier: 'Bruna',
			description: '',
			category: 'office',
			total: 1210,
			vat: 'high',
			vatAmount: 210,
			deductibleVat: 210,
			paidWith: 'business'
		},
		{ name: 'bon.pdf', type: 'application/pdf', content: pdf }
	);
	setLogo(db, { type: 'image/png', content: png(30, 10) }, 120);
	const file = join(folder(), 'back-up.db');
	writeFileSync(file, await buffer(backupFile(db, dir).stream));
	return { db, dir, file };
}

const restore = (dataDir: string, ...args: string[]) =>
	spawnSync('node', ['scripts/restore.js', ...args], {
		env: { ...process.env, DATA_DIR: dataDir },
		encoding: 'utf8'
	});

const sessions = (file: string) => {
	const db = new Database(file, { readonly: true });
	const count = db.prepare('SELECT count(*) FROM session').pluck().get();
	db.close();
	return count;
};

describe('the backup that is downloaded', () => {
	it('is complete, holds no signed-in browsers and leaves nothing behind', async () => {
		const { db, dir, file } = await backup();
		expect(sessions(file)).toBe(0);
		// The installation itself stays signed in.
		expect(db.prepare('SELECT count(*) FROM session').pluck().get()).toBe(1);
		expect(readdirSync(dir).filter((name) => name.startsWith('download-'))).toEqual([]);
		db.close();
	});
});

describe('restoring a backup', () => {
	async function expectRestored(dataDir: string) {
		const db = openDatabase(join(dataDir, 'stuiver.db'));
		expect(getName(db)).toBe('Sam');
		expect(await checkAdminPassword(db, 'correct paard batterij')).toBe(true);
		const [cost] = listCosts(db);
		expect(cost!.supplier).toBe('Bruna');
		expect(getReceipt(db, cost!.id)!.content).toEqual(pdf);
		expect(getLogo(db, currentLogoId(db)!)!.content).toEqual(png(30, 10));
		expect(currentLogo(db)!.size).toBe(120);
		expect(db.prepare('SELECT count(*) FROM session').pluck().get()).toBe(0);
		db.close();
	}

	it('works into a data folder that does not exist yet', async () => {
		const { db, file } = await backup();
		db.close();
		const before = readFileSync(file);
		const target = join(folder(), 'data');
		const result = restore(target, file);
		expect(result.stderr).toBe('');
		expect(result.status).toBe(0);
		expect(readdirSync(target)).toEqual(['stuiver.db']);
		expect(readFileSync(file)).toEqual(before);
		await expectRestored(target);
	});

	it('works into an installation that was started but never used', async () => {
		const { db, file } = await backup();
		db.close();
		const target = folder();
		openDatabase(join(target, 'stuiver.db')).close();
		expect(restore(target, file).status).toBe(0);
		await expectRestored(target);
	});

	it('works with the copy Stuiver keeps for the backup, without its sessions', async () => {
		const { db, dir } = await backup();
		const copy = writeSnapshot(db, dir);
		db.close();
		const target = folder();
		expect(restore(target, copy).status).toBe(0);
		await expectRestored(target);
	});

	it('never replaces an installation that has an account', async () => {
		const { db, file } = await backup();
		db.close();
		const target = folder();
		const other = openDatabase(join(target, 'stuiver.db'));
		await createAdmin(other, 'een ander wachtwoord');
		other.close();
		const result = restore(target, file);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('not empty');
		const kept = openDatabase(join(target, 'stuiver.db'));
		expect(await checkAdminPassword(kept, 'een ander wachtwoord')).toBe(true);
		expect(listCosts(kept)).toEqual([]);
		kept.close();
	});

	it('refuses while Stuiver has the database open', async () => {
		const { db, file } = await backup();
		db.close();
		const target = folder();
		const running = openDatabase(join(target, 'stuiver.db'));
		const result = restore(target, file);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('still running');
		running.close();
	});

	it('refuses a file that is not a backup, and changes nothing', async () => {
		const { db, dir, file } = await backup();
		const target = folder();
		const refused = (source: string, reason: string) => {
			const result = restore(target, source);
			expect(result.stderr).toContain(reason);
			expect(result.status).toBe(1);
			expect(readdirSync(target)).toEqual([]);
		};

		refused(join(target, 'weg.db'), 'There is no file');
		const text = join(folder(), 'tekst.db');
		writeFileSync(text, 'dit is geen database');
		refused(text, 'not a backup of Stuiver');
		// Half a backup, as after a broken-off download.
		const half = join(folder(), 'half.db');
		writeFileSync(half, readFileSync(file).subarray(0, 8192));
		refused(half, 'not a backup of Stuiver');
		// The live database, with part of it still next to it.
		refused(join(dir, 'stuiver.db'), 'not a backup:');
		db.close();
		// Copied on its own, without the -wal, it would restore an older state.
		const alone = join(folder(), 'stuiver.db');
		writeFileSync(alone, readFileSync(join(dir, 'stuiver.db')));
		refused(alone, 'not a backup:');

		const newer = new Database(file);
		newer.prepare("INSERT INTO schema_migrations VALUES (9999, 'later', 'x')").run();
		newer.close();
		refused(file, 'newer version');

		const unused = folder();
		const empty = openDatabase(join(unused, 'stuiver.db'));
		refused(writeSnapshot(empty, unused), 'holds no account');
		empty.close();
	});
});

describe('an unused installation', () => {
	it('does not overwrite the copy for the backup that is already there', async () => {
		const { db, dir } = await backup();
		const copy = writeSnapshot(db, dir);
		db.close();
		const before = readFileSync(copy);
		const fresh = openDatabase(':memory:');
		expect(refreshSnapshot(fresh, dir)).toBe(false);
		expect(readFileSync(copy)).toEqual(before);
		// Without a copy there is nothing to protect.
		const other = folder();
		expect(refreshSnapshot(fresh, other)).toBe(true);
		expect(existsSync(join(other, 'backup', 'stuiver.db'))).toBe(true);
	});
});

const keptIn = (dir: string) =>
	readdirSync(join(dir, 'backup')).filter((name) => /^stuiver-kept-.*\.db$/.test(name));

describe('a copy for the backup that is already there', () => {
	/** A data folder that holds nothing but the copy of another installation. */
	async function onlyTheCopy() {
		const { db, dir, file } = await backup();
		const copy = readFileSync(writeSnapshot(db, dir));
		db.close();
		const target = folder();
		mkdirSync(join(target, 'backup'));
		writeFileSync(join(target, 'backup', 'stuiver.db'), copy);
		return { target, copy, file };
	}

	it('is kept when another account is made before restoring', async () => {
		const { target, copy } = await onlyTheCopy();
		// Made a moment later than the other one, as in real life.
		await new Promise((resolve) => setTimeout(resolve, 5));
		const fresh = openDatabase(join(target, 'stuiver.db'));
		expect(refreshSnapshot(fresh, target)).toBe(false);
		await createAdmin(fresh, 'een ander wachtwoord');
		expect(refreshSnapshot(fresh, target)).toBe(true);
		const [kept] = keptIn(target);
		expect(readFileSync(join(target, 'backup', kept!))).toEqual(copy);
		// From then on the copy is simply written again.
		saveName(fresh, 'Robin');
		refreshSnapshot(fresh, target);
		expect(keptIn(target)).toHaveLength(1);
		fresh.close();
	});

	it('is kept by restoring, also when it is the file that is restored', async () => {
		const { target, copy, file } = await onlyTheCopy();
		expect(restore(target, file).status).toBe(0);
		expect(readFileSync(join(target, 'backup', keptIn(target)[0]!))).toEqual(copy);

		const other = await onlyTheCopy();
		expect(restore(other.target, join(other.target, 'backup', 'stuiver.db')).status).toBe(0);
		expect(keptIn(other.target)).toHaveLength(1);
	});

	it('is written over by its own database, also after a restart', async () => {
		const { db, dir } = await backup();
		writeSnapshot(db, dir);
		db.close();
		const again = openDatabase(join(dir, 'stuiver.db'));
		saveName(again, 'Robin');
		writeSnapshot(again, dir);
		expect(keptIn(dir)).toEqual([]);
		again.close();
	});
});

describe('a data folder put back from a backup of its files', () => {
	const names = (file: string) => {
		const db = new Database(file, { readonly: true });
		const found = db.prepare('SELECT name FROM client ORDER BY id').pluck().all();
		db.close();
		return found;
	};
	const addClient = (db: Database.Database, name: string) =>
		db.prepare("INSERT INTO client (name, created_at, updated_at) VALUES (?, 'x', 'x')").run(name);

	/** A folder whose stuiver.db was caught before the newest changes, and a copy that has them. */
	function putBack(upTo = Infinity) {
		const dir = folder();
		const db = new Database(join(dir, 'stuiver.db'));
		db.pragma('journal_mode = WAL');
		migrate(
			db,
			migrations.filter((migration) => migration.version <= upTo)
		);
		addClient(db, 'Oud');
		db.pragma('wal_checkpoint(TRUNCATE)');
		// From here the changes stand in the -wal file, which the backup does not hold.
		for (let n = 1; n <= 40; n++) addClient(db, `Nieuw ${n}`);
		const target = folder();
		mkdirSync(join(target, 'backup'));
		copyFileSync(join(dir, 'stuiver.db'), join(target, 'stuiver.db'));
		copyFileSync(writeSnapshot(db, dir), join(target, 'backup', 'stuiver.db'));
		db.close();
		return target;
	}
	/** Starts Stuiver on a folder, with or without changing something, and stops it again. */
	function start(dir: string, change?: (db: Database.Database) => void) {
		const db = openDatabase(join(dir, 'stuiver.db'));
		refreshSnapshot(db, dir);
		change?.(db);
		refreshSnapshot(db, dir);
		db.close();
	}

	it('never costs the good copy, however often Stuiver is started on it', () => {
		const dir = putBack();
		expect(names(join(dir, 'stuiver.db'))).toEqual(['Oud']);
		start(dir);
		start(dir, (db) => addClient(db, 'Later'));
		start(dir);
		expect(keptIn(dir)).toHaveLength(1);
		expect(names(join(dir, 'backup', keptIn(dir)[0]!))).toHaveLength(41);
		expect(names(join(dir, 'backup', 'stuiver.db'))).toEqual(['Oud', 'Later']);
	});

	it('also keeps it when the same start upgrades the database', () => {
		const dir = putBack(18);
		start(dir);
		expect(keptIn(dir)).toHaveLength(1);
		expect(names(join(dir, 'backup', keptIn(dir)[0]!))).toHaveLength(41);
	});

	it('keeps a copy that is damaged, or that only lacks what was removed', () => {
		const damaged = putBack();
		writeFileSync(join(damaged, 'backup', 'stuiver.db'), 'geen database');
		start(damaged);
		expect(keptIn(damaged)).toHaveLength(1);

		const dir = folder();
		start(dir, (db) => addClient(db, 'Weg'));
		const copy = new Database(join(dir, 'backup', 'stuiver.db'));
		copy.prepare('DELETE FROM client').run();
		copy.close();
		start(dir);
		expect(keptIn(dir)).toHaveLength(1);
	});

	it('keeps nothing after an ordinary stop, whoever signed in meanwhile', () => {
		const dir = folder();
		start(dir, (db) => addClient(db, 'Eerste'));
		const db = openDatabase(join(dir, 'stuiver.db'));
		createSession(db, 1_800_000_000);
		db.close();
		start(dir, (again) => addClient(again, 'Tweede'));
		start(dir);
		expect(keptIn(dir)).toEqual([]);
		expect(names(join(dir, 'backup', 'stuiver.db'))).toEqual(['Eerste', 'Tweede']);
	});

	it('holds a recent stuiver.db too, also without the -wal', () => {
		const dir = folder();
		const db = openDatabase(join(dir, 'stuiver.db'));
		addClient(db, 'Eerste');
		refreshSnapshot(db, dir);
		const alone = join(folder(), 'stuiver.db');
		copyFileSync(join(dir, 'stuiver.db'), alone);
		expect(names(alone)).toEqual(['Eerste']);
		db.close();
	});
});

describe('what an interrupted download leaves', () => {
	it('is removed, and nothing else', () => {
		const dir = folder();
		mkdirSync(join(dir, 'download-a1B2c3'));
		writeFileSync(join(dir, 'download-a1B2c3', 'stuiver.db'), 'half');
		mkdirSync(join(dir, 'download-mijn-map'));
		writeFileSync(join(dir, 'download-abc123'), 'een bestand');
		removeUnfinishedBackups(dir);
		expect(readdirSync(dir).sort()).toEqual(['download-abc123', 'download-mijn-map']);
	});
});
