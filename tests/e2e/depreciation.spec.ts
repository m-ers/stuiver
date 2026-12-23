import { expect, test, type Page } from '@playwright/test';

const password = 'een-lang-wachtwoord';

async function signIn(page: Page, path: string) {
	await page.goto('/login');
	await page.getByLabel('Wachtwoord').fill(password);
	await page.getByRole('button', { name: 'Inloggen' }).click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();
	await page.goto(path);
}

const longUse = (page: Page) =>
	page.getByRole('checkbox', { name: 'Langer dan een jaar in gebruik' });
const rowOf = (page: Page, year: number) => page.getByRole('row', { name: new RegExp(`^${year}`) });

test('a large purchase is depreciated, and its page shows the schedule', async ({ page }) => {
	await page.goto('/');
	await page.getByLabel('Naam', { exact: true }).fill('Sam');
	await page.getByLabel('Wachtwoord', { exact: true }).fill(password);
	await page.getByLabel('Wachtwoord herhalen').fill(password);
	await page.getByRole('button', { name: 'Account aanmaken' }).click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();

	await page.goto('/costs/new');
	await page.getByLabel('Datum').fill('02-04-2026');
	await page.getByLabel('Leverancier').fill('Coolblue');
	await page.getByLabel('Categorie').selectOption({ label: 'Apparatuur en inventaris' });
	// Below € 450 without VAT nothing is asked.
	await page.getByLabel('Bedrag inclusief btw').fill('544,49');
	await expect(longUse(page)).toHaveCount(0);
	await page.getByLabel('Bedrag inclusief btw').fill('1815');
	await expect(longUse(page)).not.toBeChecked();
	await longUse(page).check();
	await expect(page.getByLabel('Aantal jaren in gebruik')).toHaveValue('5');

	// A mistake keeps what was chosen.
	await page.getByLabel(/^Restwaarde/).fill('1500');
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText(/De restwaarde moet lager zijn dan €\s1\.500,00\./)).toBeVisible();
	await expect(longUse(page)).toBeChecked();
	await page.getByLabel(/^Restwaarde/).fill('');
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText('De kosten zijn opgeslagen.')).toBeVisible();

	await page.getByRole('link', { name: /Coolblue/ }).click();
	await expect(page.getByRole('heading', { name: 'Afschrijving' })).toBeVisible();
	await expect(rowOf(page, 2026)).toContainText(/€\s225,00.*€\s1\.275,00/);
	await expect(rowOf(page, 2027)).toContainText(/€\s300,00.*€\s975,00/);
	await expect(rowOf(page, 2031)).toContainText(/€\s75,00.*€\s0,00/);
	await expect(page.getByText(/voer geen terugbetaling in/)).toBeVisible();

	// Where a refund is typed, it says the same.
	await page.goto('/costs/new');
	await expect(page.getByText(/Voer dan geen terugbetaling in/)).toHaveCount(0);
	await page.getByLabel('Bedrag inclusief btw').fill('-1815');
	await expect(page.getByText(/Voer dan geen terugbetaling in/)).toBeVisible();
	await expect(longUse(page)).toHaveCount(0);
});

test('the choice is kept on a change, and can be undone', async ({ page }) => {
	await signIn(page, '/costs');
	await page.getByRole('link', { name: /Coolblue/ }).click();
	await page.getByRole('link', { name: 'Wijzigen' }).click();
	await expect(longUse(page)).toBeChecked();
	await page.getByLabel('Aantal jaren in gebruik').fill('3');
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText(/hoogstens 20% afschrijven/)).toBeVisible();

	await page.setViewportSize({ width: 320, height: 700 });
	const width = await page.evaluate(() => document.documentElement.scrollWidth);
	expect(width).toBeLessThanOrEqual(320);

	await page.getByRole('link', { name: 'Wijzigen' }).click();
	await longUse(page).uncheck();
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText('Bedrag zonder btw')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Afschrijving' })).toHaveCount(0);
});
