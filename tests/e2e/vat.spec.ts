import { expect, test, type Page } from '@playwright/test';

// One business that files a return and changes its settings. The tests follow each other.
test.describe.configure({ mode: 'serial' });

const password = 'een-lang-wachtwoord';

async function signIn(page: Page, path: string) {
	await page.goto('/login');
	await page.getByLabel('Wachtwoord').fill(password);
	await page.getByRole('button', { name: 'Inloggen' }).click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();
	await page.goto(path);
}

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

/** € 121 with € 21 VAT. */
async function addCost(page: Page, date?: string) {
	await page.goto('/costs/new');
	if (date) await page.getByLabel('Datum').fill(date);
	await page.getByLabel('Leverancier').fill('Bruna');
	await page.getByLabel('Bedrag inclusief btw').fill('121');
	await page.getByLabel('Categorie').selectOption({ label: 'Kantoorartikelen' });
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText('De kosten zijn opgeslagen.')).toBeVisible();
}

test('a quarter shows its boxes, is filed, and shows a later change', async ({ page }) => {
	const { date, key } = lastQuarter();
	await page.goto('/');
	await page.getByLabel('Naam', { exact: true }).fill('Sam');
	await page.getByLabel('Wachtwoord', { exact: true }).fill(password);
	await page.getByLabel('Wachtwoord herhalen').fill(password);
	await page.getByRole('button', { name: 'Account aanmaken' }).click();
	await expect(page.getByRole('link', { name: 'Btw', exact: true })).toBeVisible();

	await addCost(page, date);

	await page.getByRole('link', { name: 'Btw', exact: true }).click();
	await page.locator(`a[href="/vat/${key}"]`).click();
	await expect(page.getByRole('row', { name: /5b Voorbelasting/ })).toContainText('€ 21');
	await expect(page.getByRole('row', { name: /Terug te vragen/ })).toContainText('€ 21');

	await page.getByRole('button', { name: 'Markeren als ingediend' }).click();
	await expect(page.getByText(/^Ingediend op/)).toBeVisible();

	// What matters about the new cost is said right away: it is there twice, and was filed.
	await addCost(page, date);
	const warning = page.locator('.notice.warn');
	await expect(warning).toContainText('Is dit dezelfde bon?');
	await expect(warning).toContainText('De btw-aangifte over deze periode is al ingediend.');
	await warning.getByRole('link', { name: 'Bekijken' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Bruna' })).toBeVisible();
	await expect(page.getByText('De btw-aangifte over deze periode is al ingediend.')).toBeVisible();
	await page.goto(`/vat/${key}`);
	await expect(page.getByText(/Na het indienen is er iets gewijzigd/)).toBeVisible();
});

test('what was on the return already is not corrected again', async ({ page }) => {
	const { key } = lastQuarter();
	await signIn(page, `/vat/${key}`);
	const total = page.getByRole('row', { name: /Teruggevraagd/ });
	await expect(total).toContainText('€ 21');
	await page.getByRole('button', { name: 'Dit stond al in mijn aangifte' }).click();
	const question = page.getByRole('dialog');
	await expect(question).toContainText('€ -21');
	await question.getByRole('button', { name: 'Ja, dit stond erin' }).click();
	await expect(total).toContainText('€ 42');
	await expect(page.getByText(/Na het indienen is er iets gewijzigd/)).toHaveCount(0);
});

test('a filed return stays in sight until its money has moved', async ({ page }) => {
	const { key } = lastQuarter();
	await signIn(page, '/');
	const refund = page.getByRole('link', { name: /Btw-teruggaaf/ });
	await expect(refund).toContainText('Nog te ontvangen € 42');
	await refund.click();
	await page.getByRole('button', { name: 'Ontvangst vastleggen' }).click();
	await expect(page.getByText(/^Ontvangen op/)).toBeVisible();
	await expect(page.getByRole('button', { name: 'Toch niet ingediend' })).toHaveCount(0);

	await page.goto('/vat');
	await expect(page.locator(`a[href="/vat/${key}"]`)).toContainText('Ontvangen op');
	await page.goto('/');
	await expect(refund).toHaveCount(0);

	await page.goto(`/vat/${key}`);
	await page.getByRole('button', { name: 'Toch niet ontvangen' }).click();
	await expect(page.getByText('Nog te ontvangen')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Toch niet ingediend' })).toBeVisible();
});

test('another filing period starts in the year that is chosen', async ({ page }) => {
	const { key } = lastQuarter();
	const next = new Date().getFullYear() + 1;
	await signIn(page, '/settings/vat');
	await expect(page.getByLabel('Vanaf jaar')).toHaveCount(0);
	await page.getByLabel('Aangifte per').selectOption({ label: 'Jaar' });
	await page.getByLabel('Vanaf jaar').selectOption(String(next));
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText('Bedrijfsgegevens opgeslagen.')).toBeVisible();

	await page.goto('/settings');
	const setting = page.locator('a[href="/settings/vat"]');
	await expect(setting).toContainText('aangifte per kwartaal');
	await expect(setting).toContainText(`Vanaf ${next}: aangifte per jaar`);
	await page.goto('/vat');
	await expect(page.locator(`a[href="/vat/${key}"]`)).toContainText('Ingediend');
	await expect(page.getByText(/^\de kwartaal/).first()).toBeVisible();
});

test('costs from after a change of scheme follow it on request', async ({ page }) => {
	await signIn(page, '/');
	await addCost(page);
	await page.goto('/settings/vat');
	await page.getByRole('radio', { name: /^Kleineondernemersregeling/ }).check();
	await page
		.getByLabel('Geldt vanaf')
		.fill(new Date().toISOString().slice(0, 10).split('-').reverse().join('-'));
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText(/^1 kostenpost vanaf .* volgt nog de oude/)).toBeVisible();
	await page.getByRole('button', { name: 'Btw van deze kosten aanpassen' }).click();
	await expect(page.getByText('De btw van de kosten is aangepast.')).toBeVisible();
	await expect(page.getByText(/volgt nog de oude/)).toHaveCount(0);
});

test('a change of scheme says what stays behind before it goes back to the invoice', async ({
	page
}) => {
	// The cost of today lost its VAT with the change before this one, which is taken back here.
	await signIn(page, '/settings/vat?back=/invoices/1');
	await page.getByRole('radio', { name: /^Btw-plichtig/ }).check();
	await page
		.getByLabel('Geldt vanaf')
		.fill(new Date().toISOString().slice(0, 10).split('-').reverse().join('-'));
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText(/^1 kostenpost vanaf .* staat zonder btw/)).toBeVisible();
	await expect(page.getByRole('link', { name: 'Terug naar de factuur' })).toHaveAttribute(
		'href',
		'/invoices/1'
	);
});

test('on a small phone nothing sticks out sideways', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 700 });
	await signIn(page, '/vat');
	for (const path of ['/vat', `/vat/${lastQuarter().key}`]) {
		await page.goto(path);
		await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Inloggen');
		const width = await page.evaluate(() => document.documentElement.scrollWidth);
		expect(width).toBeLessThanOrEqual(320);
	}
	// Nor is one thing printed over another in the list.
	await page.goto('/vat');
	const rows = page.locator('main li a');
	await expect(rows.first()).toBeVisible();
	const clear = await rows.evaluateAll((links) =>
		links.every((link) => {
			const [name, day, state, amount] = [...link.children].map((one) => {
				const range = document.createRange();
				range.selectNodeContents(one);
				return range.getBoundingClientRect();
			});
			return (!day!.width || name!.right <= day!.left) && state!.right <= amount!.left;
		})
	);
	expect(clear).toBe(true);
});
