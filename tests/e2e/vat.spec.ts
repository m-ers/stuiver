import { expect, test } from '@playwright/test';

const password = 'een-lang-wachtwoord';

/** A day in the quarter before this one, which is over and can be filed. */
function lastQuarter() {
	// Today in the Netherlands, as the app has it, wherever the tests run.
	const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(
		new Date()
	);
	const month = Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 - 2;
	const day = new Date(Date.UTC(Number(today.slice(0, 4)), month, 15));
	return {
		date: day.toISOString().slice(0, 10).split('-').reverse().join('-'),
		key: `${day.getUTCFullYear()}-${Math.floor(day.getUTCMonth() / 3) + 1}`
	};
}

test('a quarter shows its boxes, is filed, and shows a later change', async ({ page }) => {
	const { date, key } = lastQuarter();
	await page.goto('/');
	await page.getByLabel('Naam', { exact: true }).fill('Sam');
	await page.getByLabel('Wachtwoord', { exact: true }).fill(password);
	await page.getByLabel('Wachtwoord herhalen').fill(password);
	await page.getByRole('button', { name: 'Account aanmaken' }).click();
	await expect(page.getByRole('link', { name: 'Btw', exact: true })).toBeVisible();

	const addCost = async () => {
		await page.goto('/costs/new');
		await page.getByLabel('Datum').fill(date);
		await page.getByLabel('Leverancier').fill('Bruna');
		await page.getByLabel('Bedrag inclusief btw').fill('121');
		await page.getByLabel('Categorie').selectOption({ label: 'Kantoorartikelen' });
		await page.getByRole('button', { name: 'Opslaan' }).click();
		await expect(page.getByText('De kosten zijn opgeslagen.')).toBeVisible();
	};
	await addCost();

	await page.getByRole('link', { name: 'Btw', exact: true }).click();
	await page.locator(`a[href="/vat/${key}"]`).click();
	await expect(page.getByRole('row', { name: /5b Voorbelasting/ })).toContainText('€ 21');
	await expect(page.getByRole('row', { name: /Terug te vragen/ })).toContainText('€ 21');

	await page.getByRole('button', { name: 'Markeren als ingediend' }).click();
	await expect(page.getByText(/^Ingediend op/)).toBeVisible();

	// What matters about the new cost is said right away: it is there twice, and was filed.
	await addCost();
	const warning = page.locator('.notice.warn');
	await expect(warning).toContainText('Is dit dezelfde bon?');
	await expect(warning).toContainText('De btw-aangifte over deze periode is al ingediend.');
	await warning.getByRole('link', { name: 'Bekijken' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Bruna' })).toBeVisible();
	await expect(page.getByText('De btw-aangifte over deze periode is al ingediend.')).toBeVisible();
	await page.goto(`/vat/${key}`);
	await expect(page.getByText(/Na het indienen is er iets gewijzigd/)).toBeVisible();
});

test('on a small phone nothing sticks out sideways', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 700 });
	await page.goto('/login');
	await page.getByLabel('Wachtwoord').fill(password);
	await page.getByRole('button', { name: 'Inloggen' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	for (const path of ['/vat', `/vat/${lastQuarter().key}`]) {
		await page.goto(path);
		const width = await page.evaluate(() => document.documentElement.scrollWidth);
		expect(width).toBeLessThanOrEqual(320);
	}
});
