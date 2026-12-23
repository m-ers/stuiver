import { parseMigrationFilename, type Migration } from '../migrate.ts';

// Every .sql file in this folder is bundled into the server at build time.
const files = import.meta.glob<string>('./*.sql', {
	query: '?raw',
	import: 'default',
	eager: true
});

export const migrations: Migration[] = Object.entries(files).map(([path, sql]) => ({
	...parseMigrationFilename(path),
	sql
}));
