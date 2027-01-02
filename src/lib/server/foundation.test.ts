import Database from 'better-sqlite3';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type Company, emptyCompany } from '../company.ts';
import { nl } from '../i18n/nl.ts';
import { changeAdminPassword, checkAdminPassword, createAdmin, hasAdmin } from './admin.ts';
import { getCompany, saveCompany } from './company.ts';
import { openDatabase } from './db.ts';
import { createLoginThrottle, waitMessage } from './login-throttle.ts';
import { migrate, parseMigrationFilename } from './migrate.ts';
import { migrations } from './migrations/index.ts';
import { hashPassword, passwordProblem, verifyPassword } from './password.ts';
import { getName, saveName } from './profile.ts';
import {
	createSession,
	deleteExpiredSessions,
	deleteOtherSessions,
	deleteSession,
	SESSION_LIFETIME_SECONDS,
	validateSession
} from './sessions.ts';
import { refreshSnapshot, writeSnapshot } from './snapshot.ts';

const memory = () => openDatabase(':memory:');

describe('the database', () => {
	it('has every change on the disk before it counts as saved', () => {
		const db = openDatabase(join(mkdtempSync(join(tmpdir(), 'stuiver-open-')), 'stuiver.db'));
		expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
		// 2 is FULL: also safe when the power goes.
		expect(db.pragma('synchronous', { simple: true })).toBe(2);
		db.close();
	});
});

describe('migrations', () => {
	it('creates the tables on an empty database', () => {
		const db = memory();
		const tables = db
			.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
			.pluck()
			.all();
		expect(tables).toEqual([
			'admin',
			'bank_account',
			'bank_import',
			'bank_import_line',
			'bank_line',
			'bank_payment',
			'client',
			'company',
			'cost',
			'cost_draft',
			'cost_receipt',
			'invoice',
			'invoice_line',
			'invoice_pdf',
			'invoice_series',
			'invoice_vat',
			'logo',
			'payment',
			'profile',
			'schema_migrations',
			'session',
			// SQLite keeps the last id of the payments here.
			'sqlite_sequence',
			'vat_period',
			'vat_return',
			'vat_scheme'
		]);
	});

	it('runs each migration once, in order', () => {
		const db = new Database(':memory:');
		const steps = [
			{ version: 2, name: 'second', sql: 'ALTER TABLE t ADD COLUMN b TEXT' },
			{ version: 1, name: 'first', sql: 'CREATE TABLE t (a TEXT)' }
		];
		expect(migrate(db, steps)).toBe(2);
		expect(migrate(db, steps)).toBe(0);
		expect(
			db.prepare('SELECT version FROM schema_migrations ORDER BY version').pluck().all()
		).toEqual([1, 2]);
	});

	it('undoes a migration that fails halfway', () => {
		const db = new Database(':memory:');
		const broken = [
			{ version: 1, name: 'broken', sql: 'CREATE TABLE t (a TEXT); CREATE TABLE t (a TEXT)' }
		];
		expect(() => migrate(db, broken)).toThrow();
		expect(db.prepare("SELECT count(*) FROM sqlite_master WHERE name = 't'").pluck().get()).toBe(0);
		expect(db.prepare('SELECT count(*) FROM schema_migrations').pluck().get()).toBe(0);
	});

	it('refuses a database made by a newer version', () => {
		const db = new Database(':memory:');
		migrate(db, [
			{ version: 1, name: 'first', sql: 'CREATE TABLE t (a TEXT)' },
			{ version: 2, name: 'second', sql: 'CREATE TABLE u (a TEXT)' }
		]);
		expect(() => migrate(db, [{ version: 1, name: 'first', sql: '' }])).toThrow(/newer version/);
	});

	it('refuses two migrations with the same number', () => {
		const db = new Database(':memory:');
		const twice = [
			{ version: 1, name: 'a', sql: 'CREATE TABLE a (x TEXT)' },
			{ version: 1, name: 'b', sql: 'CREATE TABLE b (x TEXT)' }
		];
		expect(() => migrate(db, twice)).toThrow(/share version 1/);
	});

	it('reads the version and name from a file name', () => {
		expect(parseMigrationFilename('./0001_foundation.sql')).toEqual({
			version: 1,
			name: 'foundation'
		});
		expect(() => parseMigrationFilename('./foundation.sql')).toThrow();
	});
});

describe('passwords', () => {
	it('accepts the right password and rejects a wrong one', async () => {
		const stored = await hashPassword('correct paard batterij');
		expect(stored.startsWith('scrypt:32768:8:3:')).toBe(true);
		expect(await verifyPassword('correct paard batterij', stored)).toBe(true);
		expect(await verifyPassword('correct paard batterij!', stored)).toBe(false);
	});

	it('gives the same password a different hash each time', async () => {
		expect(await hashPassword('correct paard batterij')).not.toBe(
			await hashPassword('correct paard batterij')
		);
	});

	it('rejects a damaged stored value instead of failing', async () => {
		expect(await verifyPassword('x', '')).toBe(false);
		expect(await verifyPassword('x', 'scrypt:32768:8:3:c2FsdA:dG9vLXNob3J0')).toBe(false);
		expect(await verifyPassword('x', 'plain:secret')).toBe(false);
	});

	it('asks for at least ten characters', () => {
		expect(passwordProblem('negen tek', nl)).toBe(
			'Het wachtwoord moet minimaal 10 tekens bevatten.'
		);
		expect(passwordProblem('tien teken', nl)).toBeUndefined();
		expect(passwordProblem('x'.repeat(201), nl)).toBe(
			'Het wachtwoord mag maximaal 200 tekens bevatten.'
		);
	});
});

describe('administrator', () => {
	it('does not exist on a fresh installation', () => {
		expect(hasAdmin(memory())).toBe(false);
	});

	it('is created once: a second attempt cannot replace the password', async () => {
		const db = memory();
		expect(await createAdmin(db, 'eerste wachtwoord')).toBe(true);
		expect(await createAdmin(db, 'tweede wachtwoord')).toBe(false);
		expect(hasAdmin(db)).toBe(true);
		expect(await checkAdminPassword(db, 'eerste wachtwoord')).toBe(true);
		expect(await checkAdminPassword(db, 'tweede wachtwoord')).toBe(false);
	});

	it('can change the password', async () => {
		const db = memory();
		await createAdmin(db, 'eerste wachtwoord');
		await changeAdminPassword(db, 'nieuw wachtwoord');
		expect(await checkAdminPassword(db, 'eerste wachtwoord')).toBe(false);
		expect(await checkAdminPassword(db, 'nieuw wachtwoord')).toBe(true);
	});

	it('rejects every password while no administrator exists', async () => {
		expect(await checkAdminPassword(memory(), '')).toBe(false);
	});
});

describe('profile', () => {
	it('has no name on a fresh installation', () => {
		expect(getName(memory())).toBe('');
	});

	it('keeps the name, also when it is changed', () => {
		const db = memory();
		saveName(db, 'Sam');
		expect(getName(db)).toBe('Sam');
		saveName(db, 'Robin');
		expect(getName(db)).toBe('Robin');
		expect(db.prepare('SELECT count(*) FROM profile').pluck().get()).toBe(1);
	});

	it('survives a password reset, which removes only the password and the sessions', async () => {
		const db = memory();
		await createAdmin(db, 'eerste wachtwoord');
		saveName(db, 'Sam');
		db.prepare('DELETE FROM session').run();
		db.prepare('DELETE FROM admin').run();
		expect(hasAdmin(db)).toBe(false);
		expect(getName(db)).toBe('Sam');
	});
});

describe('sessions', () => {
	const now = 1_800_000_000;

	it('accepts the cookie value it handed out, and nothing else', () => {
		const db = memory();
		const token = createSession(db, now);
		expect(validateSession(db, token, now + 60)).not.toBe('none');
		expect(validateSession(db, token + 'x', now + 60)).toBe('none');
		expect(validateSession(db, '', now + 60)).toBe('none');
	});

	it('stores only a hash of the cookie value', () => {
		const db = memory();
		const token = createSession(db, now);
		const stored = db.prepare('SELECT token_hash FROM session').pluck().get();
		expect(stored).not.toBe(token);
		expect(stored).toMatch(/^[0-9a-f]{64}$/);
	});

	it('expires after thirty days without use', () => {
		const db = memory();
		const token = createSession(db, now);
		expect(validateSession(db, token, now + SESSION_LIFETIME_SECONDS - 1)).not.toBe('none');
		const other = createSession(db, now);
		expect(validateSession(db, other, now + SESSION_LIFETIME_SECONDS)).toBe('none');
		expect(db.prepare('SELECT count(*) FROM session').pluck().get()).toBe(1);
	});

	it('stays alive while it is being used', () => {
		const db = memory();
		const token = createSession(db, now);
		const day = 24 * 60 * 60;
		for (let days = 20; days <= 100; days += 20) {
			expect(validateSession(db, token, now + days * day)).not.toBe('none');
		}
	});

	it('says when the thirty days were renewed, so the cookie can be renewed too', () => {
		const db = memory();
		const token = createSession(db, now);
		expect(validateSession(db, token, now + 60)).toBe('valid');
		const hour = 60 * 60;
		expect(validateSession(db, token, now + hour)).toBe('renewed');
		// Not again on every click: only after another hour.
		expect(validateSession(db, token, now + hour + 60)).toBe('valid');
		expect(validateSession(db, token, now + 2 * hour)).toBe('renewed');
	});

	it('signs out one device, or all others', () => {
		const db = memory();
		const phone = createSession(db, now);
		const laptop = createSession(db, now);
		const tablet = createSession(db, now);
		deleteSession(db, tablet);
		expect(validateSession(db, tablet, now)).toBe('none');
		deleteOtherSessions(db, laptop);
		expect(validateSession(db, phone, now)).toBe('none');
		expect(validateSession(db, laptop, now)).not.toBe('none');
		deleteOtherSessions(db);
		expect(validateSession(db, laptop, now)).toBe('none');
	});

	it('does not keep anyone from reading when the disk takes nothing', () => {
		const db = memory();
		const token = createSession(db, now);
		const expired = createSession(db, now - SESSION_LIFETIME_SECONDS);
		db.pragma('query_only = ON');
		expect(() => createSession(db, now)).toThrow(/readonly/);
		// Not renewed, so the cookie is not renewed either; it stays valid for its thirty days.
		const hour = 60 * 60;
		expect(validateSession(db, token, now + 2 * hour)).toBe('valid');
		expect(validateSession(db, expired, now)).toBe('none');
		expect(() => deleteExpiredSessions(db, now)).not.toThrow();
		expect(validateSession(db, token, now + SESSION_LIFETIME_SECONDS)).toBe('none');

		db.pragma('query_only = OFF');
		expect(validateSession(db, token, now + 2 * hour)).toBe('renewed');
	});

	it('clears out expired sessions', () => {
		const db = memory();
		createSession(db, now);
		createSession(db, now + 100);
		deleteExpiredSessions(db, now + SESSION_LIFETIME_SECONDS + 50);
		expect(db.prepare('SELECT count(*) FROM session').pluck().get()).toBe(1);
	});
});

describe('login throttle', () => {
	// One wrong attempt: it is counted when it starts and judged when the answer is known.
	const miss = (throttle: ReturnType<typeof createLoginThrottle>, sender: string, at: number) => {
		expect(throttle.begin(sender, at)).toBe(0);
		return throttle.fail(sender, at);
	};

	it('allows four mistakes, then blocks for 30 seconds, doubling each time', () => {
		const throttle = createLoginThrottle();
		for (let i = 0; i < 4; i++) expect(miss(throttle, 'laptop', 0)).toBe(0);
		expect(miss(throttle, 'laptop', 0)).toBe(30_000);
		expect(throttle.begin('laptop', 29_999)).toBe(1);
		expect(miss(throttle, 'laptop', 30_000)).toBe(60_000);
	});

	it('never blocks for longer than fifteen minutes', () => {
		const throttle = createLoginThrottle();
		let at = 0;
		let wait = 0;
		for (let i = 0; i < 20; i++) {
			wait = miss(throttle, 'laptop', at);
			at += wait;
		}
		expect(wait).toBe(15 * 60_000);
	});

	it('starts afresh after a successful sign-in', () => {
		const throttle = createLoginThrottle();
		for (let i = 0; i < 4; i++) miss(throttle, 'laptop', 0);
		expect(throttle.begin('laptop', 0)).toBe(0);
		throttle.succeed('laptop');
		for (let i = 0; i < 4; i++) expect(miss(throttle, 'laptop', 0)).toBe(0);
	});

	it('counts attempts that arrive at the same moment, before any answer is known', () => {
		const throttle = createLoginThrottle();
		const waits = Array.from({ length: 300 }, () => throttle.begin('laptop', 0));
		expect(waits.filter((wait) => wait === 0)).toHaveLength(5);
		expect(waits[5]).toBe(30_000);
	});

	it('does not lock out one device for the mistakes of another', () => {
		const throttle = createLoginThrottle();
		for (let i = 0; i < 5; i++) miss(throttle, 'other device', 0);
		expect(throttle.begin('other device', 1000)).toBe(29_000);
		expect(throttle.begin('laptop', 1000)).toBe(0);
	});

	it('makes everyone wait when many addresses guess together', () => {
		const throttle = createLoginThrottle();
		for (let i = 0; i < 50; i++) miss(throttle, `address ${i}`, 0);
		expect(throttle.begin('address 50', 1000)).toBe(15 * 60_000 - 1000);
		expect(throttle.begin('address 50', 15 * 60_000)).toBe(0);
	});

	it('forgets a sender that stays away for an hour', () => {
		const throttle = createLoginThrottle();
		for (let i = 0; i < 4; i++) miss(throttle, 'laptop', 0);
		for (let i = 0; i < 4; i++) expect(miss(throttle, 'laptop', 60 * 60_000)).toBe(0);
	});
});

describe('waitMessage', () => {
	it('counts in seconds under a minute and in minutes above, rounded up', () => {
		expect(waitMessage(400, nl)).toBe('Probeer het over 1 seconde opnieuw.');
		expect(waitMessage(29_001, nl)).toBe('Probeer het over 30 seconden opnieuw.');
		expect(waitMessage(60_000, nl)).toBe('Probeer het over 1 minuut opnieuw.');
		expect(waitMessage(15 * 60_000, nl)).toBe('Probeer het over 15 minuten opnieuw.');
	});
});

describe('copy for the backup', () => {
	const folder = () => mkdtempSync(join(tmpdir(), 'stuiver-copy-'));

	it('is a complete database of its own', () => {
		const dir = folder();
		const db = openDatabase(join(dir, 'stuiver.db'));
		saveName(db, 'Sam');
		const copy = new Database(writeSnapshot(db, dir), { readonly: true });
		expect(copy.prepare('SELECT name FROM profile').pluck().get()).toBe('Sam');
		expect(copy.pragma('integrity_check', { simple: true })).toBe('ok');
		copy.close();
		// Only the finished copy is left behind, no half-written file.
		expect(readdirSync(join(dir, 'backup'))).toEqual(['stuiver.db']);
		db.close();
	});

	it('is written again only when something changed', () => {
		const dir = folder();
		const db = openDatabase(join(dir, 'stuiver.db'));
		expect(refreshSnapshot(db, dir)).toBe(true);
		expect(refreshSnapshot(db, dir)).toBe(false);
		saveName(db, 'Robin');
		expect(refreshSnapshot(db, dir)).toBe(true);
		const copy = new Database(join(dir, 'backup', 'stuiver.db'), { readonly: true });
		expect(copy.prepare('SELECT name FROM profile').pluck().get()).toBe('Robin');
		copy.close();
		db.close();
	});

	it('is written again when it was taken away, also when nothing changed', () => {
		const dir = folder();
		const db = openDatabase(join(dir, 'stuiver.db'));
		saveName(db, 'Sam');
		refreshSnapshot(db, dir);
		rmSync(join(dir, 'backup'), { recursive: true });
		expect(refreshSnapshot(db, dir)).toBe(true);
		expect(readdirSync(join(dir, 'backup'))).toEqual(['stuiver.db']);
		expect(refreshSnapshot(db, dir)).toBe(false);
		db.close();
	});
});

describe('copy from before an upgrade', () => {
	/** A data folder with the database of an older version of Stuiver. */
	function olderInstallation() {
		const dir = mkdtempSync(join(tmpdir(), 'stuiver-upgrade-'));
		const file = join(dir, 'stuiver.db');
		const old = new Database(file);
		migrate(
			old,
			migrations.filter((migration) => migration.version <= 3)
		);
		return { dir, file, old };
	}

	it('keeps the database as it was', () => {
		const { dir, file, old } = olderInstallation();
		old.close();

		openDatabase(file).close();
		const path = join(dir, 'backup', 'stuiver-before-upgrade-3.db');
		const copy = new Database(path, { readonly: true });
		expect(copy.prepare('SELECT MAX(version) FROM schema_migrations').pluck().get()).toBe(3);
		copy.close();

		// Up to date now: opening again copies nothing more.
		openDatabase(file).close();
		expect(readdirSync(join(dir, 'backup'))).toEqual(['stuiver-before-upgrade-3.db']);
	});

	it('holds what was added since an earlier try to upgrade', () => {
		const { dir, file, old } = olderInstallation();
		// An upgrade that failed, after which the older version was used for weeks.
		const copy = join(dir, 'backup', 'stuiver-before-upgrade-3.db');
		mkdirSync(join(dir, 'backup'));
		old.prepare('VACUUM INTO ?').run(copy);
		old
			.prepare(
				"INSERT INTO client (name, created_at, updated_at) VALUES ('Bakkerij De Korenbloem', 'x', 'x')"
			)
			.run();
		old.close();

		openDatabase(file).close();
		const kept = new Database(copy, { readonly: true });
		expect(kept.prepare('SELECT MAX(version) FROM schema_migrations').pluck().get()).toBe(3);
		expect(kept.prepare('SELECT name FROM client').pluck().all()).toEqual([
			'Bakkerij De Korenbloem'
		]);
		kept.close();
		// One file per version, however often a failing upgrade is tried.
		expect(readdirSync(join(dir, 'backup'))).toEqual(['stuiver-before-upgrade-3.db']);
	});

	it('is not made for a new installation', () => {
		const dir = mkdtempSync(join(tmpdir(), 'stuiver-new-'));
		openDatabase(join(dir, 'stuiver.db')).close();
		expect(readdirSync(dir)).not.toContain('backup');
	});
});

describe('business details', () => {
	const company: Company = {
		name: 'Voorbeeld Advies',
		address: 'Dorpsstraat 12',
		postcode: '1234 AB',
		city: 'Voorbeeldstad',
		kvk: '12345678',
		vatScheme: 'standard',
		vatPeriod: 'quarter',
		vatId: 'NL001234567B01',
		iban: 'NL91ABNA0417164300',
		accountHolder: 'V. Voorbeeld',
		email: 'info@voorbeeld.nl',
		phone: '06 12345678',
		paymentTermDays: 30
	};

	it('are empty on a fresh installation', () => {
		expect(getCompany(memory())).toEqual(emptyCompany);
	});

	it('come back exactly as saved, and can be changed', () => {
		const db = memory();
		saveCompany(db, company);
		expect(getCompany(db)).toEqual(company);
		saveCompany(db, { ...company, city: 'Elders', paymentTermDays: 14 });
		expect(getCompany(db)).toEqual({ ...company, city: 'Elders', paymentTermDays: 14 });
		saveCompany(db, { ...company, vatScheme: 'exempt', vatId: '' });
		expect(getCompany(db)).toEqual({ ...company, vatScheme: 'exempt', vatId: '' });
		expect(db.prepare('SELECT count(*) FROM company').pluck().get()).toBe(1);
	});
});
