import { devices, expect, test, type Page } from '@playwright/test';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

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

test('a downloaded backup is restored into an empty installation', async ({
	page,
	browser,
	baseURL
}) => {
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

	// A second Stuiver on the restored folder, one port further.
	const port = Number(new URL(baseURL!).port) + 1;
	const origin = `http://localhost:${port}`;
	let server: ChildProcess | undefined;
	try {
		server = spawn('node', ['build'], {
			env: { ...process.env, DATA_DIR: restored, PORT: String(port), ORIGIN: origin },
			stdio: 'ignore'
		});
		await expect
			.poll(() =>
				fetch(`${origin}/healthz`).then(
					(response) => response.status,
					() => 0
				)
			)
			.toBe(200);

		const context = await browser.newContext({ baseURL: origin, locale: 'nl-NL' });
		const other = await context.newPage();
		await signIn(other, '/costs');
		await other.getByRole('link', { name: /Bruna/ }).click();
		await expect(other.getByRole('img', { name: 'Bon van Bruna' })).toBeVisible();
		await context.close();
	} finally {
		server?.kill();
	}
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
