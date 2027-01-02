import { devices, expect, test, type Browser, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

// One fresh installation, used from the first visit onwards. The tests depend on each
// other's result, so they run in order and stop at the first failure.
test.describe.configure({ mode: 'serial' });

const firstPassword = 'correct paard batterij';
const secondPassword = 'nog een beter wachtwoord';

async function signIn(page: Page, password: string, path = '/login') {
	await page.goto(path);
	await page.getByLabel('Wachtwoord').fill(password);
	await page.getByRole('button', { name: 'Inloggen' }).click();
}

async function createAccount(page: Page, name: string, password: string, repeat = password) {
	await page.getByLabel('Naam', { exact: true }).fill(name);
	await page.getByLabel('Wachtwoord', { exact: true }).fill(password);
	await page.getByLabel('Wachtwoord herhalen').fill(repeat);
	await page.getByRole('button', { name: 'Account aanmaken' }).click();
}

/** The overview greets you by name: "Goedemorgen, Sam". */
const overview = (page: Page, name = '\\S+') =>
	page.getByRole('heading', {
		level: 1,
		name: new RegExp(`^Goede(morgen|middag|navond), ${name}$`)
	});

const pathOf = (page: Page) => new URL(page.url()).pathname;

/** A day as it is typed, "23-12-2026", `days` from today in the Netherlands. */
const day = (days = 0) =>
	new Intl.DateTimeFormat('nl-NL', {
		timeZone: 'Europe/Amsterdam',
		day: '2-digit',
		month: '2-digit',
		year: 'numeric'
	}).format(Date.now() + days * 86_400_000);

test('a fresh installation asks you to create your account before anything else', async ({
	page
}) => {
	for (const path of ['/', '/settings/company', '/login']) {
		await page.goto(path);
		expect(pathOf(page)).toBe('/welcome');
	}
	await expect(page.getByRole('heading', { name: 'Account aanmaken' })).toBeVisible();

	await createAccount(page, '', 'te kort');
	await expect(page.getByText('Vul uw naam in.')).toBeVisible();
	await expect(page.getByText('Het wachtwoord moet minimaal 10 tekens bevatten.')).toBeVisible();

	await createAccount(page, 'Sam', firstPassword, 'iets heel anders');
	await expect(page.getByText('De wachtwoorden komen niet overeen.')).toBeVisible();
	// The name that was typed is still there.
	await expect(page.getByLabel('Naam', { exact: true })).toHaveValue('Sam');

	await page.getByLabel('Wachtwoord', { exact: true }).fill(firstPassword);
	await page.getByLabel('Wachtwoord herhalen').fill(firstPassword);
	await page.getByRole('button', { name: 'Account aanmaken' }).click();
	await expect(overview(page, 'Sam')).toBeVisible();
	await expect(page.getByText('Uw bedrijfsgegevens zijn nog niet compleet.')).toBeVisible();
});

test('the welcome screen cannot replace an existing password', async ({ page, baseURL }) => {
	await page.goto('/welcome');
	expect(pathOf(page)).toBe('/login');

	const response = await page.request.post('/welcome', {
		form: { name: 'Indringer', password: 'een indringer hier', repeat: 'een indringer hier' },
		headers: { origin: baseURL!, accept: 'text/html' },
		maxRedirects: 0
	});
	expect(response.status()).toBe(303);
	expect(response.headers()['location']).toContain('/login');

	await signIn(page, 'een indringer hier');
	await expect(page.getByText('Onjuist wachtwoord.')).toBeVisible();
	await signIn(page, firstPassword);
	await expect(overview(page, 'Sam')).toBeVisible();
});

test('the name can be changed under Settings', async ({ page }) => {
	await signIn(page, firstPassword, '/settings');
	await page.getByRole('link', { name: /^Naam\s+Sam$/ }).click();
	await expect(page.getByRole('heading', { name: 'Naam wijzigen' })).toBeVisible();

	await page.getByLabel('Naam', { exact: true }).fill('');
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText('Vul uw naam in.')).toBeVisible();

	await page.getByLabel('Naam', { exact: true }).fill(' Robin ');
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText('Naam gewijzigd.')).toBeVisible();
	await expect(page.getByLabel('Naam', { exact: true })).toHaveValue('Robin');
	await page.goto('/');
	await expect(overview(page, 'Robin')).toBeVisible();
});

test('business details: mistakes are marked, good values are tidied and kept', async ({ page }) => {
	await signIn(page, firstPassword);
	await page.getByRole('link', { name: 'Bedrijfsgegevens invullen' }).click();
	await expect(page.getByRole('heading', { name: 'Bedrijfsgegevens' })).toBeVisible();

	await page.getByLabel('Bedrijfsnaam').fill('Voorbeeld Advies');
	await page.getByLabel('Postcode').fill('12 ab');
	await page.getByLabel('KvK-nummer').fill('1234');
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText('Controleer de gemarkeerde velden.')).toBeVisible();
	await expect(page.getByText('Ongeldige postcode. Gebruik het formaat 1234 AB.')).toBeVisible();
	await expect(page.getByText('Een KvK-nummer bestaat uit 8 cijfers.')).toBeVisible();
	// What was typed is still there to correct.
	await expect(page.getByLabel('Bedrijfsnaam')).toHaveValue('Voorbeeld Advies');
	await expect(page.getByLabel('KvK-nummer')).toHaveValue('1234');

	await page.getByLabel('Straat en huisnummer').fill('Dorpsstraat 12');
	await page.getByLabel('Postcode').fill('1234ab');
	await page.getByLabel('Plaats').fill('Voorbeeldstad');
	await page.getByLabel('KvK-nummer').fill('1234 5678');
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText('Bedrijfsgegevens opgeslagen.')).toBeVisible();
	await expect(page.getByLabel('Postcode')).toHaveValue('1234 AB');
	await expect(page.getByLabel('KvK-nummer')).toHaveValue('12345678');

	// Still there after loading the page again.
	await page.reload();
	await expect(page.getByLabel('Plaats')).toHaveValue('Voorbeeldstad');

	await page.goto('/settings/vat');
	await page.getByLabel('Btw-identificatienummer').fill('nl001234567b01');
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByLabel('Btw-identificatienummer')).toHaveValue('NL001234567B01');

	await page.goto('/settings/payment');
	await page.getByLabel('IBAN').fill('NL00 ABNA 0000 0000 00');
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText('Ongeldig IBAN.')).toBeVisible();
	await page.getByLabel('IBAN').fill('nl91abna0417164300');
	await page.getByLabel('Tenaamstelling').fill('V. Voorbeeld');
	await page.getByLabel('Betalingstermijn (dagen)').fill('30');
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByLabel('IBAN')).toHaveValue('NL91 ABNA 0417 1643 00');
	// Saving one form leaves what another asked as it was.
	await page.goto('/settings/company');
	await expect(page.getByLabel('Plaats')).toHaveValue('Voorbeeldstad');

	// The details are shown under Settings, not on the overview.
	await page.goto('/settings');
	await expect(page.getByRole('link', { name: /Bedrijfsgegevens/ })).toContainText(
		'Voorbeeld Advies'
	);
	await expect(page.getByText('NL91 ABNA 0417 1643 00')).toBeVisible();
	await expect(
		page.getByText(/Stuiver \d+\.\d+\.\d+\S*\s+(Commit \S+, gebouwd|Gebouwd) op \d+ \w+ \d{4}/)
	).toBeVisible();
	await expect(page.getByText('Btw-plichtig, aangifte per kwartaal')).toBeVisible();
	await page.goto('/');
	await expect(overview(page)).toBeVisible();
	await expect(page.getByText('Uw bedrijfsgegevens zijn nog niet compleet.')).toHaveCount(0);
	await expect(page.getByText('Voorbeeldstad')).toHaveCount(0);
});

test('VAT scheme: an exempt business needs no VAT identification number', async ({ page }) => {
	await signIn(page, firstPassword, '/settings/vat');
	await page.getByLabel('Btw-identificatienummer').fill('');
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText('Bedrijfsgegevens opgeslagen.')).toBeVisible();
	await page.goto('/');
	await expect(page.getByText('Uw bedrijfsgegevens zijn nog niet compleet.')).toBeVisible();
	await page.goto('/settings');
	await expect(page.getByText('Ontbreekt: btw-identificatienummer.')).toBeVisible();

	for (const scheme of ['Kleineondernemersregeling (KOR)', 'Vrijgesteld van btw']) {
		await page.goto('/settings/vat');
		await page
			.getByRole('radio', { name: new RegExp(`^${scheme.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) })
			.check();
		await page.getByLabel('Geldt vanaf').fill(day());
		await page.getByRole('button', { name: 'Opslaan' }).click();
		await expect(page.getByText('Bedrijfsgegevens opgeslagen.')).toBeVisible();
		await page.reload();
		await expect(
			page.getByRole('radio', {
				name: new RegExp(`^${scheme.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
			})
		).toBeChecked();

		await page.goto('/settings');
		await expect(page.locator('a[href="/settings/vat"]')).toContainText(scheme);
		await expect(page.locator('a[href="/settings/vat"]')).toBeVisible();
		await expect(page.getByText('Nog niet compleet.')).toHaveCount(0);
		await page.goto('/');
		await expect(page.getByText('Uw bedrijfsgegevens zijn nog niet compleet.')).toHaveCount(0);
	}

	// A change filled in ahead leaves today as it is, and Settings says when it comes.
	await page.goto('/settings/vat');
	await expect(page.getByLabel('Geldt vanaf')).toHaveCount(0);
	await page.getByRole('radio', { name: /^Btw-plichtig/ }).check();
	await page.getByLabel('Btw-identificatienummer').fill('NL001234567B01');
	await page.getByLabel('Geldt vanaf').fill(day(60));
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText('Bedrijfsgegevens opgeslagen.')).toBeVisible();
	await page.goto('/settings');
	await expect(page.locator('a[href="/settings/vat"]')).toContainText('Vrijgesteld van btw');
	await expect(page.getByText(/^Vanaf .+: Btw-plichtig$/)).toBeVisible();
});

test('signed out, every page leads to the login screen and then back', async ({ page }) => {
	for (const path of ['/', '/settings', '/settings/password']) {
		await page.goto(path);
		expect(pathOf(page)).toBe('/login');
	}
	await expect(page.locator('html')).toHaveAttribute('lang', 'nl');

	await signIn(page, 'verkeerd wachtwoord', '/settings/company');
	await expect(page.getByText('Onjuist wachtwoord.')).toBeVisible();
	await page.getByLabel('Wachtwoord').fill(firstPassword);
	await page.getByRole('button', { name: 'Inloggen' }).click();
	await expect(page.getByRole('heading', { name: 'Bedrijfsgegevens' })).toBeVisible();
	expect(pathOf(page)).toBe('/settings/company');
});

test('the login screen says so when it is opened on another address than the configured one', async ({
	page,
	baseURL
}) => {
	const other = baseURL!.replace('localhost', '127.0.0.1');
	await page.goto(`${other}/login`);
	await expect(page.getByText('Inloggen werkt niet via dit adres')).toBeVisible();
	await expect(
		page.getByText(
			`Stuiver is ingesteld op ${baseURL}, maar u gebruikt ${other}. Pas ORIGIN aan in compose.yaml en start Stuiver opnieuw.`,
			{ exact: true }
		)
	).toBeVisible();
});

test('the login screen says why signing in cannot be stored', async ({ page }) => {
	await page.goto('/login?disk=full');
	await expect(page.getByRole('alert')).toHaveText(
		'Inloggen lukt niet: de schijf van de server is vol.'
	);
	await page.goto('/login?disk=iets');
	await expect(page.getByRole('heading', { name: 'Inloggen' })).toBeVisible();
	await expect(page.getByRole('alert')).toHaveCount(0);
});

test('without Pocket ID there is no button and no way in through it', async ({ page }) => {
	await page.goto('/login');
	await expect(page.getByText('Pocket ID')).toHaveCount(0);
	for (const path of ['/auth/pocket-id', '/auth/pocket-id/callback?code=x&state=y']) {
		await page.goto(path);
		expect(pathOf(page)).toBe('/login');
	}
});

test('the login screen never sends you to another website', async ({ page }) => {
	await signIn(page, firstPassword, '/login?next=//voorbeeld.example/weg');
	await expect(overview(page)).toBeVisible();
	expect(page.url()).toBe(new URL('/', page.url()).href);
});

test('a place to return to with unusual characters does not break signing in', async ({ page }) => {
	await signIn(page, firstPassword, '/login?next=%2F%E2%82%AC');
	await expect(page.getByRole('heading', { name: 'Pagina niet gevonden' })).toBeVisible();
	expect(pathOf(page)).toBe('/%E2%82%AC');
});

test('signing out ends the session for good', async ({ page, context }) => {
	await signIn(page, firstPassword);
	await expect(overview(page)).toBeVisible();
	const cookies = await context.cookies();
	expect(cookies.find((c) => c.name === 'stuiver_session')?.httpOnly).toBe(true);

	await page.goto('/settings');
	await page.getByRole('button', { name: 'Uitloggen' }).click();
	await expect(page.getByRole('heading', { name: 'Inloggen' })).toBeVisible();

	// Even a kept copy of the cookie no longer works.
	await context.addCookies(cookies);
	await page.goto('/');
	expect(pathOf(page)).toBe('/login');
});

test('changing the password signs out other devices', async ({ page, browser }) => {
	const other = await (await browser.newContext()).newPage();
	await signIn(other, firstPassword);
	await expect(overview(other)).toBeVisible();

	const change = async (current: string, next: string) => {
		await page.getByLabel('Huidig wachtwoord').fill(current);
		await page.getByLabel('Nieuw wachtwoord', { exact: true }).fill(next);
		await page.getByLabel('Nieuw wachtwoord herhalen').fill(next);
		await page.getByRole('button', { name: 'Opslaan' }).click();
	};
	await signIn(page, firstPassword, '/settings/password');
	await change('niet het goede', secondPassword);
	await expect(page.getByText('Het huidige wachtwoord is onjuist.')).toBeVisible();
	await change(firstPassword, secondPassword);
	await expect(page.getByText('Wachtwoord gewijzigd.')).toBeVisible();

	// This device stays signed in, the other one does not.
	await page.goto('/');
	expect(pathOf(page)).toBe('/');
	await other.goto('/');
	expect(pathOf(other)).toBe('/login');

	await signIn(other, firstPassword);
	await expect(other.getByText('Onjuist wachtwoord.')).toBeVisible();
	await signIn(other, secondPassword);
	await expect(overview(other)).toBeVisible();
	await other.context().close();
});

test('long names and addresses do not widen the screen', async ({ page }) => {
	await signIn(page, secondPassword, '/settings/company');
	await page.getByLabel('Bedrijfsnaam').fill('Fysiotherapiepraktijk De Nieuwe Vaart Amsterdam');
	await page.getByLabel('E-mailadres').fill('administratie@fysiotherapiepraktijkdenieuwevaart.nl');
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText('Bedrijfsgegevens opgeslagen.')).toBeVisible();
	// The two tests below measure every screen with these values, on a phone and a desktop.
});

async function checkScreens(browser: Browser, options: Parameters<Browser['newContext']>[0]) {
	const context = await browser.newContext({ locale: 'nl-NL', ...options });
	const page = await context.newPage();
	const origin = new URL(test.info().project.use.baseURL!).origin;
	const elsewhere: string[] = [];
	const errors: string[] = [];
	page.on('request', (request) => {
		const url = request.url();
		if (!url.startsWith(origin) && !url.startsWith('data:')) elsewhere.push(url);
	});
	page.on('pageerror', (error) => errors.push(String(error)));
	page.on('console', (message) => {
		if (message.type() === 'error') errors.push(message.text());
	});

	await signIn(page, secondPassword);
	await expect(overview(page)).toBeVisible();
	for (const path of [
		'/',
		'/settings',
		'/settings/account',
		'/settings/company',
		'/settings/company/logo',
		'/settings/vat',
		'/settings/payment',
		'/settings/appearance',
		'/settings/password'
	]) {
		await page.goto(path, { waitUntil: 'networkidle' });
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow, `${path} is wider than the screen`).toBeLessThanOrEqual(0);
	}
	expect(elsewhere, 'requests to other servers').toEqual([]);
	expect(errors, 'errors in the browser').toEqual([]);
	await context.close();
}

test('the screens fit a phone and nothing is fetched from elsewhere', async ({ browser }) => {
	const { defaultBrowserType: _, ...iPhone } = devices['iPhone 15'];
	await checkScreens(browser, iPhone);
});

test('the screens fit a desktop, also in dark mode', async ({ browser }) => {
	await checkScreens(browser, { viewport: { width: 1280, height: 860 }, colorScheme: 'dark' });
});

test('the server answers a health check and sends protective headers', async ({ request }) => {
	const health = await request.get('/healthz');
	expect(health.status()).toBe(200);
	expect(await health.text()).toBe('ok');

	const login = await request.get('/login');
	const headers = login.headers();
	expect(headers['content-security-policy']).toContain("default-src 'self'");
	expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
	expect(headers['x-content-type-options']).toBe('nosniff');
	expect(headers['x-frame-options']).toBe('DENY');
	expect(headers['cache-control']).toBe('no-store');
});

test('a form sent from another website is refused', async ({ request }) => {
	const response = await request.post('/login', {
		form: { password: secondPassword },
		headers: { origin: 'https://ergens-anders.example' }
	});
	expect(response.status()).toBe(403);
});

test('forgotten password: the reset command sets a new one and keeps everything else', async ({
	page,
	browser
}) => {
	const other = await (await browser.newContext()).newPage();
	await signIn(other, secondPassword);
	await expect(overview(other)).toBeVisible();

	// Run without a terminal, the command reads the new password from its input.
	const reset = (input: string) =>
		spawnSync('node', ['scripts/reset-password.js'], {
			// The data folder of this installation: see playwright.config.ts.
			env: { ...process.env, DATA_DIR: join(process.env.STUIVER_TEST_DATA!, 'foundation') },
			input,
			encoding: 'utf8'
		});
	const refused = reset('te kort\nte kort\n');
	expect(refused.status).toBe(1);
	expect(refused.stderr).toContain('The password must be at least 10 characters long.');
	expect(reset('').status).toBe(1);

	const done = reset(`${firstPassword}\n${firstPassword}\n`);
	expect(done.stdout).toContain('Password changed.');
	expect(done.status).toBe(0);

	// Nobody can choose a password from the browser: the welcome screen stays closed.
	await page.goto('/welcome');
	expect(pathOf(page)).toBe('/login');
	// Every device is signed out, and only the new password works.
	await other.goto('/');
	expect(pathOf(other)).toBe('/login');
	await other.context().close();
	await signIn(page, secondPassword);
	await expect(page.getByText('Onjuist wachtwoord.')).toBeVisible();
	await signIn(page, firstPassword);
	await expect(overview(page, 'Robin')).toBeVisible();
	await page.goto('/settings');
	await expect(page.locator('a[href="/settings/company"]')).toContainText('Fysiotherapiepraktijk');
});

test('five wrong passwords in a row block signing in for a while', async ({ page }) => {
	for (let attempt = 1; attempt <= 4; attempt++) {
		await signIn(page, `verkeerd wachtwoord ${attempt}`);
		await expect(page.getByText('Onjuist wachtwoord.')).toBeVisible();
	}
	await signIn(page, 'verkeerd wachtwoord 5');
	await expect(
		page.getByText('Te veel inlogpogingen. Probeer het over 30 seconden opnieuw.')
	).toBeVisible();

	// During the block even the right password is refused.
	await signIn(page, firstPassword);
	await expect(page.getByText('Te veel inlogpogingen.')).toBeVisible();
	expect(pathOf(page)).toBe('/login');
});
