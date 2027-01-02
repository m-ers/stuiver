import { devices, expect, test, type Page } from '@playwright/test';
import Database from 'better-sqlite3';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

// One installation with a cost in it, exported and backed up, and then restored into a
// second, empty one. The tests depend on each other's result, so they run in order.
test.describe.configure({ mode: 'serial' });

const password = 'correct paard batterij';

const photo = {
	name: 'bon.png',
	mimeType: 'image/png',
	buffer: Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
		'base64'
	)
};

async function signIn(page: Page, path: string) {
	await page.goto('/login');
	await page.getByLabel('Wachtwoord').fill(password);
	await page.getByRole('button', { name: 'Inloggen' }).click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();
	await page.goto(path);
}

async function downloadBy(page: Page, link: string) {
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('link', { name: link }).click()
	]);
	return { name: download.suggestedFilename(), content: readFileSync(await download.path()) };
}

/** A second Stuiver on a data folder of its own, one port further, until the work is done. */
async function withSecond(
	dataDir: string,
	work: (origin: string, server: ChildProcess) => Promise<void>,
	env: Record<string, string> = {}
) {
	const port = Number(new URL(test.info().project.use.baseURL!).port) + 1;
	const origin = `http://localhost:${port}`;
	const server = spawn('node', ['build'], {
		env: { ...process.env, DATA_DIR: dataDir, PORT: String(port), ORIGIN: origin, ...env },
		stdio: 'ignore'
	});
	const stopped = once(server, 'exit');
	try {
		await expect
			.poll(() =>
				fetch(`${origin}/healthz`).then(
					(response) => response.status,
					() => 0
				)
			)
			.toBe(200);
		await work(origin, server);
	} finally {
		server.kill();
		await stopped;
	}
}

test('without anything there is nothing to export, and nothing without signing in', async ({
	page
}) => {
	for (const path of ['', '/backup', '/year.zip?year=2026', '/costs.csv?year=2026']) {
		const response = await page.request.get(`/settings/data${path}`, { maxRedirects: 0 });
		expect(response.status(), path).toBe(303);
	}

	await page.goto('/');
	await page.getByLabel('Naam', { exact: true }).fill('Sam');
	await page.getByLabel('Wachtwoord', { exact: true }).fill(password);
	await page.getByLabel('Wachtwoord herhalen').fill(password);
	await page.getByRole('button', { name: 'Account aanmaken' }).click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();

	await page.goto('/settings');
	await page.getByRole('link', { name: 'Exporteren en back-up' }).click();
	await expect(page.getByText('Nog niets te exporteren.')).toBeVisible();
});

test('the costs of a year can be downloaded', async ({ page }) => {
	await signIn(page, '/costs/new');
	await page.getByLabel('Leverancier').fill('Bruna');
	await page.getByLabel('Bedrag inclusief btw').fill('12,10');
	await page.getByLabel('Categorie').selectOption({ label: 'Kantoorartikelen' });
	await page.getByLabel('Foto of pdf kiezen').setInputFiles(photo);
	await expect(page.getByText('bon.png')).toBeVisible();
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText('De kosten zijn opgeslagen.')).toBeVisible();

	await page.goto('/settings/data');
	const year = await page.getByLabel('Jaar').inputValue();

	const costs = await downloadBy(page, 'Kosten (csv)');
	expect(costs.name).toBe(`kosten-${year}.csv`);
	expect(costs.content.toString('utf8')).toContain(';Bruna;;Kantoorartikelen;Hoog tarief;12,10;');

	const invoices = await downloadBy(page, 'Facturen (csv)');
	expect(invoices.name).toBe(`facturen-${year}.csv`);
	expect(invoices.content.toString('utf8')).toContain('Factuurnummer;Soort;Factuurdatum');

	const zip = await downloadBy(page, 'Alles met pdf’s en bonnen (zip)');
	expect(zip.name).toBe(`stuiver-${year}.zip`);
	expect(zip.content.subarray(0, 4)).toEqual(Buffer.from('PK\u0003\u0004'));
	expect(zip.content.includes(photo.buffer)).toBe(true);

	const unknown = await page.request.get('/settings/data/year.zip?year=nu');
	expect(unknown.status()).toBe(404);
});

test('a downloaded backup is restored into an empty installation', async ({ page, browser }) => {
	await signIn(page, '/settings/data');
	const backup = await downloadBy(page, 'Back-up downloaden');
	expect(backup.name).toMatch(/^stuiver-back-up-\d{4}-\d{2}-\d{2}\.db$/);
	// The download was streamed from a file that is gone again.
	const left = readdirSync(join(process.env.STUIVER_TEST_DATA!, 'export'));
	expect(left.filter((name) => name.startsWith('download-'))).toEqual([]);
	const file = test.info().outputPath(backup.name);
	writeFileSync(file, backup.content);

	// The installation it came from is not empty: restoring there is refused.
	const data = process.env.STUIVER_TEST_DATA!;
	const restore = (dataDir: string) =>
		spawnSync('node', ['scripts/restore.js', file], {
			env: { ...process.env, DATA_DIR: dataDir },
			encoding: 'utf8'
		});
	const refused = restore(join(data, 'export'));
	expect(refused.status).toBe(1);

	const restored = join(data, 'restored');
	const done = restore(restored);
	expect(done.stderr).toBe('');
	expect(done.status).toBe(0);

	await withSecond(restored, async (origin) => {
		const context = await browser.newContext({ baseURL: origin, locale: 'nl-NL' });
		const other = await context.newPage();
		await signIn(other, '/costs');
		await other.getByRole('link', { name: /Bruna/ }).click();
		await expect(other.getByRole('img', { name: 'Bon van Bruna' })).toBeVisible();
		await context.close();
	});
});

const copyFails = 'De kopie voor de back-up lukt niet: Stuiver kan niet schrijven in de map data.';

test('a copy for the backup that fails is said in the app, until it works again', async ({
	browser
}) => {
	const dataDir = join(process.env.STUIVER_TEST_DATA!, 'restored');
	const look = (path: string, check: (page: Page) => Promise<void>) =>
		withSecond(dataDir, async (origin) => {
			const context = await browser.newContext({ baseURL: origin, locale: 'nl-NL' });
			const page = await context.newPage();
			await signIn(page, path);
			await check(page);
			await context.close();
		});

	chmodSync(join(dataDir, 'backup'), 0o500);
	try {
		await look('/', async (page) => {
			await expect(page.getByRole('alert')).toHaveText(copyFails);
			await page.goto('/settings/data');
			await expect(page.getByRole('alert')).toHaveText(copyFails);
		});
	} finally {
		chmodSync(join(dataDir, 'backup'), 0o700);
	}

	await look('/', async (page) => {
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(page.getByRole('alert')).toHaveCount(0);
		await page.goto('/settings/data');
		await expect(
			page.getByText(/^Laatste kopie voor de back-up van uw server: \d+ \w+ \d{4} om \d\d:\d\d\.$/)
		).toBeVisible();

		// A download that cannot be made says why, instead of saving something else.
		chmodSync(dataDir, 0o500);
		try {
			await page.getByRole('link', { name: 'Back-up downloaden' }).click();
			await expect(page.getByRole('alert')).toHaveText(
				'Downloaden van de back-up lukt niet: Stuiver kan niet schrijven in de map data.'
			);
		} finally {
			chmodSync(dataDir, 0o700);
		}
		// Once it works, the message is gone.
		await downloadBy(page, 'Back-up downloaden');
		await expect(page.getByRole('alert')).toHaveCount(0);
	});
});

test('stopping writes the last copy in time, also when a connection hangs', async ({ browser }) => {
	const dataDir = join(process.env.STUIVER_TEST_DATA!, 'restored');
	const [, seconds] = /SHUTDOWN_TIMEOUT=(\d+)/.exec(readFileSync('Dockerfile', 'utf8'))!;
	await withSecond(
		dataDir,
		async (origin, server) => {
			const context = await browser.newContext({ baseURL: origin, locale: 'nl-NL' });
			const page = await context.newPage();
			await signIn(page, '/settings/account');
			await page.getByLabel('Naam', { exact: true }).fill('Robin');
			await page.getByRole('button', { name: 'Opslaan' }).click();
			await expect(page.getByText('Naam gewijzigd.')).toBeVisible();
			await context.close();

			// A phone that loses its signal halfway through sending something.
			const hanging = httpRequest(`${origin}/login`, {
				method: 'POST',
				headers: {
					origin,
					'content-type': 'application/x-www-form-urlencoded',
					'content-length': '1000'
				}
			});
			const broken = once(hanging, 'error');
			await new Promise((written) => hanging.write('password=', written));
			await setTimeout(300);

			const before = Date.now();
			server.kill();
			await once(server, 'exit');
			await broken;
			// Docker ends a program that has not stopped after ten seconds.
			expect(Date.now() - before).toBeLessThan(9000);
			const copy = new Database(join(dataDir, 'backup', 'stuiver.db'), { readonly: true });
			expect(copy.prepare('SELECT name FROM profile').pluck().get()).toBe('Robin');
			copy.close();
		},
		{ SHUTDOWN_TIMEOUT: seconds! }
	);
});

test('the screen fits a phone', async ({ browser }) => {
	const { defaultBrowserType: _, ...iPhone } = devices['iPhone 15'];
	const context = await browser.newContext({
		locale: 'nl-NL',
		baseURL: test.info().project.use.baseURL,
		...iPhone
	});
	const page = await context.newPage();
	await signIn(page, '/settings/data');
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
	await page.screenshot({ path: test.info().outputPath('phone.png'), fullPage: true });
	await context.close();
});
