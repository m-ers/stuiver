import type Database from 'better-sqlite3';

/** The name Stuiver addresses you by. Empty until the account has been created. */
export function getName(db: Database.Database): string {
	const row = db.prepare('SELECT name FROM profile WHERE id = 1').get() as
		{ name: string } | undefined;
	return row?.name ?? '';
}

export function saveName(db: Database.Database, name: string): void {
	db.prepare(
		`INSERT INTO profile (id, name, updated_at) VALUES (1, ?, ?)
		 ON CONFLICT (id) DO UPDATE SET
			name = excluded.name, updated_at = excluded.updated_at`
	).run(name, new Date().toISOString());
}
