import type { Cookies } from '@sveltejs/kit';
import Database from 'better-sqlite3';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { diskProblem } from './disk.ts';
import { saveName } from './profile.ts';

/** A running server of its own, on a new data folder. */
async function server(dir = mkdtempSync(join(tmpdir(), 'stuiver-db-'))) {
	vi.stubEnv('DATA_DIR', dir);
	vi.resetModules();
	return { dir, ...(await import('./db.ts')) };
}

const QUARTER = 15 * 60_000;
const nameIn = (file: string) => {
	const db = new Database(file, { readonly: true });
	const name = db.prepare('SELECT name FROM profile').pluck().get();
	db.close();
	return name;
};

afterEach(() => {
	// Closes what a test left open.
	process.emit('sveltekit:shutdown' as never);
	vi.useRealTimers();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe('the state of the copy for the backup', () => {
	it('is the moment it was last up to date, also when nothing had changed', async () => {
		vi.useFakeTimers({ now: new Date('2027-01-02T13:00:00Z') });
		const { snapshotState, keepSnapshotFresh } = await server();
		expect(snapshotState()).toEqual({});
		keepSnapshotFresh();
		expect(snapshotState()).toEqual({ at: new Date('2027-01-02T13:00:00Z') });
		vi.advanceTimersByTime(QUARTER);
		expect(snapshotState()).toEqual({ at: new Date('2027-01-02T13:15:00Z') });
	});

	it('says what is wrong until a copy succeeds, and the last good copy stays', async () => {
		vi.useFakeTimers({ now: new Date('2027-01-02T13:00:00Z') });
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { dir, getDb, snapshotState, keepSnapshotFresh } = await server();
		saveName(getDb(), 'Sam');
		keepSnapshotFresh();
		const backup = join(dir, 'backup');

		chmodSync(backup, 0o500);
		saveName(getDb(), 'Robin');
		vi.advanceTimersByTime(2 * QUARTER);
		expect(snapshotState()).toEqual({
			at: new Date('2027-01-02T13:00:00Z'),
			problem: 'readonly'
		});
		expect(log).toHaveBeenCalledTimes(2);
		expect(nameIn(join(backup, 'stuiver.db'))).toBe('Sam');

		chmodSync(backup, 0o700);
		vi.advanceTimersByTime(QUARTER);
		expect(snapshotState()).toEqual({ at: new Date('2027-01-02T13:45:00Z') });
		expect(nameIn(join(backup, 'stuiver.db'))).toBe('Robin');
		expect(readdirSync(backup)).toEqual(['stuiver.db']);
	});

	it('also says so when the reason is not known', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { dir, snapshotState, keepSnapshotFresh } = await server();
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, 'backup'), 'in the way');
		keepSnapshotFresh();
		expect(snapshotState()).toEqual({ problem: 'unknown' });
	});
});

describe('signing in on a disk that takes nothing', () => {
	it('leads back to the login screen with the reason', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { getDb } = await server();
		const { startSession } = await import('./session-cookie.ts');
		const set = vi.fn();
		const signIn = () =>
			startSession({ set } as unknown as Cookies, new URL('http://localhost:3000/login'));
		signIn();
		expect(set).toHaveBeenCalledTimes(1);

		// The database may not grow any further, which to SQLite is the same as a full disk.
		getDb().pragma('max_page_count = 1');
		expect(() => {
			for (let n = 0; n < 1000; n++) signIn();
		}).toThrow(expect.objectContaining({ status: 303, location: '/login?disk=full' }));
		set.mockClear();
		getDb().pragma('query_only = ON');
		expect(signIn).toThrow(expect.objectContaining({ location: '/login?disk=readonly' }));
		expect(set).not.toHaveBeenCalled();
	});
});

describe('diskProblem', () => {
	it('tells a disk that takes nothing from any other mistake', () => {
		const withCode = (code: string) => Object.assign(new Error('x'), { code });
		expect(diskProblem(withCode('SQLITE_FULL'))).toBe('full');
		expect(diskProblem(withCode('ENOSPC'))).toBe('full');
		expect(diskProblem(withCode('SQLITE_READONLY'))).toBe('readonly');
		expect(diskProblem(withCode('SQLITE_CANTOPEN'))).toBe('readonly');
		expect(diskProblem(withCode('EACCES'))).toBe('readonly');
		expect(diskProblem(withCode('SQLITE_IOERR_WRITE'))).toBe('broken');
		expect(diskProblem(withCode('SQLITE_CONSTRAINT_UNIQUE'))).toBeUndefined();
		expect(diskProblem(new Error('x'))).toBeUndefined();
		expect(diskProblem(undefined)).toBeUndefined();
	});
});
