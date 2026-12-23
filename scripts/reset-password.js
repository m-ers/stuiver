#!/usr/bin/env node
// Forgotten password? This sets a new one and signs out every device. The bookkeeping
// is kept.
//
//   docker exec -it stuiver node scripts/reset-password.js
import Database from 'better-sqlite3';
import { randomBytes, scryptSync } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { text } from 'node:stream/consumers';

const file = join(resolve(process.env.DATA_DIR ?? './data'), 'stuiver.db');
if (!existsSync(file)) {
	console.error(`No database found at ${file}.`);
	process.exit(1);
}

// `docker exec` runs as root. Continue as the owner of the database, so that no file in
// the data folder ends up owned by root.
if (process.getuid?.() === 0) {
	const owner = statSync(file);
	process.setgid(owner.gid);
	process.setuid(owner.uid);
}

const db = new Database(file);
db.pragma('busy_timeout = 5000');
if (!db.prepare('SELECT 1 FROM admin WHERE id = 1').get()) {
	console.error('There is no account yet. Open Stuiver to create one.');
	process.exit(1);
}

// The same rules and the same way of storing as src/lib/server/password.ts.
function problemWith(password, repeat) {
	if (password.length < 10) return 'The password must be at least 10 characters long.';
	if (password.length > 200) return 'The password may be at most 200 characters long.';
	if (password !== repeat) return 'The passwords do not match.';
	return undefined;
}

function hashPassword(password) {
	const [N, r, p] = [2 ** 15, 8, 3];
	const salt = randomBytes(16);
	const key = scryptSync(password.normalize('NFKC'), salt, 32, {
		N,
		r,
		p,
		maxmem: 128 * 1024 * 1024
	});
	return ['scrypt', N, r, p, salt.toString('base64url'), key.toString('base64url')].join(':');
}

// Asks a question in the terminal without showing what is typed.
async function askHidden(question) {
	const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
	const terminal = createInterface({ input: process.stdin, output: silent, terminal: true });
	terminal.on('SIGINT', () => {
		process.stdout.write('\n');
		process.exit(130);
	});
	process.stdout.write(question);
	const answer = await terminal.question('');
	terminal.close();
	process.stdout.write('\n');
	return answer;
}

let password;
if (process.stdin.isTTY) {
	for (;;) {
		password = await askHidden('New password (at least 10 characters): ');
		const problem = problemWith(password, await askHidden('Repeat the new password: '));
		if (!problem) break;
		console.log(`${problem} Try again.`);
	}
} else {
	// Without a terminal the password is read from the input: once, or twice on two lines.
	const lines = (await text(process.stdin)).split(/\r?\n/);
	password = lines[0] ?? '';
	if (password === '') {
		console.error('No password received. Use this command:');
		console.error('  docker exec -it stuiver node scripts/reset-password.js');
		process.exit(1);
	}
	const problem = problemWith(password, lines[1] || password);
	if (problem) {
		console.error(problem);
		process.exit(1);
	}
}

const passwordHash = hashPassword(password);
db.transaction(() => {
	db.prepare('UPDATE admin SET password_hash = ?, updated_at = ? WHERE id = 1').run(
		passwordHash,
		new Date().toISOString()
	);
	db.prepare('DELETE FROM session').run();
})();
db.close();

console.log('Password changed. All devices are signed out.');
