import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.describe.configure({ mode: 'serial' });

const password = 'een-lang-wachtwoord';
// Today in the Netherlands, as the app has it, wherever the tests run.
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(new Date());
const year = Number(today.slice(0, 4));

async function signIn(page: Page, path: string) {
	await page.goto('/login');
	await page.getByLabel('Wachtwoord').fill(password);
	await page.getByRole('button', { name: 'Inloggen' }).click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();
	await page.goto(path);
}

test('a cost shows in the overview, the year, the journal and the file', async ({ page }) => {
	await page.goto('/');
	await page.getByLabel('Naam', { exact: true }).fill('Sam');
	await page.getByLabel('Wachtwoord', { exact: true }).fill(password);
	await page.getByLabel('Wachtwoord herhalen').fill(password);
	await page.getByRole('button', { name: 'Account aanmaken' }).click();
	await expect(page.getByText('Nog geen facturen of kosten.')).toBeVisible();

	await page.goto('/costs/new');
	await page.getByLabel('Leverancier').fill('Bruna');
	await page.getByLabel('Bedrag inclusief btw').fill('121');
	await page.getByLabel('Categorie').selectOption({ label: 'Kantoorartikelen' });
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText('De kosten zijn opgeslagen.')).toBeVisible();

	await page.goto('/');
	await expect(page.getByRole('link', { name: /Volgende btw-aangifte/ })).toContainText(
		'Terug te vragen tot nu toe € 21'
	);
	await expect(page.getByText('Geen openstaande facturen.')).toBeVisible();

	// This year is shown; a month can be picked, and a receipt added from here.
	await expect(
		page.getByRole('heading', { level: 2, name: String(year), exact: true })
	).toBeVisible();
	await page
		.getByRole('navigation', { name: 'Periode' })
		.getByRole('link', { name: 'Maand' })
		.click();
	await expect(page).toHaveURL(new RegExp(`period=${year}-m${Number(today.slice(5, 7))}$`));
	await expect(page.getByRole('definition').nth(1)).toContainText('€ 100,00');
	await expect(page.getByRole('link', { name: 'Bon toevoegen' })).toHaveAttribute(
		'href',
		'/costs/new'
	);

	await page.getByRole('main').getByRole('link', { name: 'Jaaroverzicht' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Jaaroverzicht ${year}`);
	await expect(page.getByRole('row', { name: /^Kantoorartikelen/ })).toContainText('€ 100,00');
	await expect(page.getByRole('row', { name: /^Verlies/ })).toContainText('€ 100,00');
	await expect(page.getByText('niet uw echte banksaldo')).toBeVisible();
	// Both sides of the balance end on the same amount: € 21 of VAT less € 121 paid.
	const totals = page.getByRole('row', { name: /^Totaal €/ });
	await expect(totals).toHaveCount(2);
	await expect(totals.first()).toContainText('€ -100,00');
	await expect(totals.last()).toContainText('€ -100,00');

	await page.getByRole('link', { name: 'Journaal' }).click();
	await expect(page.getByRole('row', { name: /Voorbelasting/ })).toContainText('€ 21,00');
	await page.getByRole('link', { name: 'Datum' }).click();
	await expect(page.getByRole('columnheader', { name: /Datum/ })).toHaveAttribute(
		'aria-sort',
		'descending'
	);

	const download = page.waitForEvent('download');
	await page.getByRole('link', { name: 'Csv downloaden' }).click();
	const file = await download;
	expect(file.suggestedFilename()).toBe(`Stuiver journaal ${year}.csv`);
	const csv = readFileSync(await file.path(), 'utf8');
	expect(csv).toContain('Bruna;Zakelijke rekening;;121,00');
});

test('there is no page for a year without bookings', async ({ page }) => {
	await signIn(page, '/year/1999');
	await expect(page.getByRole('heading', { name: 'Pagina niet gevonden' })).toBeVisible();
});

test('on a small phone nothing sticks out sideways', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 700 });
	await signIn(page, '/');
	for (const path of [
		'/',
		`/?period=${year}-4`,
		`/?period=${year}-m12`,
		`/year/${year}`,
		`/year/${year}/journal`
	]) {
		await page.goto(path);
		const width = await page.evaluate(() => document.documentElement.scrollWidth);
		expect(width, path).toBeLessThanOrEqual(320);
	}
});
