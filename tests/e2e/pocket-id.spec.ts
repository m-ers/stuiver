import { expect, test, type Page } from '@playwright/test';
import { startFakeIssuer } from '../fake-issuer.ts';

// An installation with Pocket ID set up: see playwright.config.ts. The provider is a fake
// one that runs here and signs in without a screen.
test.describe.configure({ mode: 'serial' });

const password = 'correct paard batterij';
let issuer: Awaited<ReturnType<typeof startFakeIssuer>>;

test.beforeAll(async () => {
	issuer = await startFakeIssuer({
		port: Number(new URL(process.env.STUIVER_TEST_ISSUER!).port),
		secret: 'test-secret'
	});
});
test.afterAll(() => issuer.close());

const button = (page: Page) => page.getByRole('link', { name: 'Inloggen met Pocket ID' });
const pathOf = (page: Page) => new URL(page.url()).pathname;

test('Pocket ID cannot create the account of a fresh installation', async ({ page }) => {
	for (const path of ['/auth/pocket-id', '/auth/pocket-id/callback?code=x&state=y']) {
		await page.goto(path);
		expect(pathOf(page)).toBe('/welcome');
	}
	expect(issuer.requests).toEqual([]);
	await page.getByLabel('Naam', { exact: true }).fill('Sam');
	await page.getByLabel('Wachtwoord', { exact: true }).fill(password);
	await page.getByLabel('Wachtwoord herhalen').fill(password);
	await page.getByRole('button', { name: 'Account aanmaken' }).click();
	await expect(page.getByRole('heading', { level: 1, name: /, Sam$/ })).toBeVisible();
});

test('the owner signs in with Pocket ID and lands where they were going', async ({
	page,
	context
}) => {
	await page.goto('/settings');
	await button(page).click();
	await expect(page.getByRole('heading', { name: 'Instellingen' })).toBeVisible();
	const names = (await context.cookies()).map((cookie) => cookie.name);
	expect(names).toContain('stuiver_session');
	expect(names).not.toContain('stuiver_oidc');
});

test('unusual characters in the place to return to are no problem', async ({ page }) => {
	await page.goto('/login?next=%2F%E2%82%AC');
	await button(page).click();
	await expect(page.getByRole('heading', { name: 'Pagina niet gevonden' })).toBeVisible();
	expect(pathOf(page)).toBe('/%E2%82%AC');
});

test('another Pocket ID account is refused', async ({ page }) => {
	issuer.subject = 'somebody-else';
	await page.goto('/login');
	await button(page).click();
	await expect(page.getByText('Dit Pocket ID-account heeft geen toegang.')).toBeVisible();
	await page.goto('/');
	expect(pathOf(page)).toBe('/login');
	issuer.subject = 'owner-sub';
});

test('a made-up answer does not sign in', async ({ page }) => {
	await page.goto('/auth/pocket-id/callback?code=x&state=y');
	await expect(page.getByText('Inloggen met Pocket ID is niet gelukt.')).toBeVisible();
	await page.goto('/');
	expect(pathOf(page)).toBe('/login');
});

test('the password keeps working, also when Pocket ID is unreachable', async ({ page }) => {
	issuer.metadata = () => ({});
	await page.goto('/login');
	await button(page).click();
	await expect(page.getByText('Pocket ID is niet bereikbaar.')).toBeVisible();
	await page.getByLabel('Wachtwoord').fill(password);
	await page.getByRole('button', { name: 'Inloggen', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1, name: /, Sam$/ })).toBeVisible();
});

test('the login screen fits a phone', async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 700 });
	await page.goto('/login');
	await expect(button(page)).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});
