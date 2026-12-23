import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The browser tests run against the built app with its own, empty data folder.
// Run them with `npm run test:e2e` (this builds first).
const port = 4173;
const origin = `http://localhost:${port}`;
process.env.STUIVER_TEST_DATA ??= mkdtempSync(join(tmpdir(), 'stuiver-e2e-'));

export default defineConfig({
	testDir: 'tests/e2e',
	// The tests share one installation and follow each other like a first day of use.
	fullyParallel: false,
	workers: 1,
	reporter: 'list',
	use: {
		...devices['Desktop Chrome'],
		baseURL: origin,
		locale: 'nl-NL'
	},
	webServer: {
		command: 'node build',
		url: `${origin}/healthz`,
		reuseExistingServer: false,
		env: {
			DATA_DIR: process.env.STUIVER_TEST_DATA,
			PORT: String(port),
			ORIGIN: origin
		}
	}
});
