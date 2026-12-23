import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The browser tests run against the built app. Each test file gets an installation of
// its own with an empty data folder, on its own port.
// Run them with `npm run test:e2e` (this builds first).
const installations = [
	{ name: 'foundation', port: 4173 },
	{ name: 'invoices', port: 4174 },
	{ name: 'costs', port: 4175 },
	{ name: 'vat', port: 4176 },
	// Its tests start a second Stuiver on the port after this one, to restore into.
	{ name: 'export', port: 4179 }
];
const origin = (port: number) => `http://localhost:${port}`;
// Made once and handed on, because Playwright reads this file again in its workers.
process.env.STUIVER_TEST_DATA ??= mkdtempSync(join(tmpdir(), 'stuiver-e2e-'));
const data = process.env.STUIVER_TEST_DATA;

export default defineConfig({
	testDir: 'tests/e2e',
	// The tests of a file share one installation and follow each other like days of use.
	fullyParallel: false,
	workers: 1,
	reporter: 'list',
	projects: installations.map(({ name, port }) => ({
		name,
		testMatch: `${name}.spec.ts`,
		use: { ...devices['Desktop Chrome'], baseURL: origin(port), locale: 'nl-NL' }
	})),
	webServer: installations.map(({ name, port }) => ({
		command: 'node build',
		url: `${origin(port)}/healthz`,
		reuseExistingServer: false,
		env: {
			DATA_DIR: join(data, name),
			PORT: String(port),
			ORIGIN: origin(port),
			BODY_SIZE_LIMIT: '12M'
		}
	}))
});
