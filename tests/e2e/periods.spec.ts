import { devices, expect, test, type Page } from '@playwright/test';

// The period of an invoice line. The tests depend on each other's result, so they run in
// order and stop at the first failure.
test.describe.configure({ mode: 'serial' });

const password = 'correct paard batterij';
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(new Date());
const year = Number(today.slice(0, 4));

async function signIn(page: Page, path = '/') {
	await page.goto('/login');
	await page.getByLabel('Wachtwoord').fill(password);
	await page.getByRole('button', { name: 'Inloggen' }).click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();
	if (path !== '/') await page.goto(path);
}

const save = (page: Page) => page.getByRole('button', { name: 'Opslaan' }).click();
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('a new installation with a client', async ({ page }) => {
	await page.goto('/');
	await page.getByLabel('Naam', { exact: true }).fill('Sam');
	await page.getByLabel('Wachtwoord', { exact: true }).fill(password);
	await page.getByLabel('Wachtwoord herhalen').fill(password);
	await page.getByRole('button', { name: 'Account aanmaken' }).click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();

	await page.goto('/settings/company');
	await page.getByLabel('Bedrijfsnaam').fill('Jansen Ontwerp');
	await page.getByLabel('Straat en huisnummer').fill('Kerkstraat 12');
	await page.getByLabel('Postcode').fill('3511 AB');
	await page.getByLabel('Plaats').fill('Utrecht');
	await page.getByLabel('KvK-nummer').fill('12345678');
	await save(page);
	await page.goto('/settings/vat');
	await page.getByLabel('Btw-identificatienummer').fill('NL001234567B01');
	await save(page);
	await page.goto('/settings/payment');
	await page.getByLabel('IBAN').fill('NL91ABNA0417164300');
	await save(page);
	await expect(page.getByText('Bedrijfsgegevens opgeslagen.')).toBeVisible();

	await page.goto('/contacts/new');
	await page.getByLabel('Naam', { exact: true }).fill('Bakkerij De Korenbloem');
	await page.getByLabel('Straat en huisnummer').fill('Molenweg 3');
	await page.getByLabel('Postcode').fill('5678 CD');
	await page.getByLabel('Plaats').fill('Broodstad');
	await save(page);
	await page.waitForURL(/\/contacts\/1/);
});

const line = (page: Page, n: number) => page.getByRole('listitem', { name: `Regel ${n}` });

test('a period is chosen or typed per line', async ({ page }) => {
	await signIn(page, '/invoices/new?client=1');
	const first = line(page, 1);
	await first.getByLabel('Omschrijving').fill('Onderhoud website');
	await first.getByLabel('Prijs').fill('1200,00');
	// Hidden until asked.
	await expect(first.getByLabel('Snelle keuze')).toBeHidden();
	await first.locator('summary').click();
	await first.getByLabel('Snelle keuze').selectOption(`${year + 1}-y`);
	await expect(first.getByLabel('Datum of vanaf')).toHaveValue(`01-01-${year + 1}`);
	await expect(first.getByLabel('t/m')).toHaveValue(`31-12-${year + 1}`);
	await expect(first.locator('summary')).toHaveText(
		`Periode: 1 januari t/m 31 december ${year + 1}`
	);
	// Choosing does not close the box.
	await expect(first.getByLabel('Snelle keuze')).toBeVisible();

	// With a period on every line the delivery date follows from them.
	await expect(page.getByRole('textbox', { name: /Leverdatum/ })).toHaveCount(0);
	await expect(page.getByRole('main')).toContainText(`31-12-${year + 1}`);

	await button(page, 'Regel toevoegen').click();
	const second = line(page, 2);
	await second.getByLabel('Omschrijving').fill('Advies op locatie');
	await second.getByLabel('Prijs').fill('85,00');
	await second.locator('summary').click();
	// One click gives the lines below the same period.
	await button(page, 'Op alle regels hieronder toepassen').click();
	await expect(second.getByLabel('Datum of vanaf')).toHaveValue(`01-01-${year + 1}`);
	await expect(second.getByLabel('t/m')).toHaveValue(`31-12-${year + 1}`);
	await second.getByLabel('Datum of vanaf').fill(`03-03-${year}`);
	await second.getByLabel('t/m').fill('');
	await save(page);

	const paper = page.getByRole('article');
	await expect(paper).toContainText(`Periode: 1 januari t/m 31 december ${year + 1}`);
	await expect(paper).toContainText(`Leverdatum: 3 maart ${year}`);
	await button(page, 'Factuur aanmaken').click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Factuur ${year}-0001`);
	const pdf = await page.request.get('/invoices/1/pdf');
	expect(pdf.ok()).toBe(true);
});

test('a copy is for the period that follows', async ({ page }) => {
	await signIn(page, '/invoices/1');
	await button(page, 'Kopiëren').click();
	// The line for a whole year goes on with the next; a single day says nothing about that.
	await expect(
		page.getByText('Niet alle periodes zijn doorgeschoven. Vul de andere opnieuw in.')
	).toBeVisible();
	const paper = page.getByRole('article');
	await expect(paper).toContainText(`Periode: 1 januari t/m 31 december ${year + 2}`);
	await expect(paper).not.toContainText('3 maart');
	await page.getByRole('button', { name: 'Concept verwijderen' }).click();
	await page.getByRole('button', { name: 'Ja, verwijderen' }).click();
	await expect(page.getByText('Het concept is verwijderd.')).toBeVisible();
});

test('the turnover counts in the year of the period', async ({ page }) => {
	await signIn(page, `/year/${year + 1}`);
	await expect(page.getByRole('main')).toContainText('1.200,00');
});

/** The field of a date with its calendar, by the name of the field. */
const dateField = (page: Page, name: string | RegExp) =>
	page.locator('.field', { has: page.getByRole('textbox', { name }) });
const openCalendar = async (page: Page, name: string | RegExp) => {
	await dateField(page, name).getByRole('button', { name: 'Kalender' }).click();
	const calendar = dateField(page, name).getByRole('group');
	await expect(calendar).toBeVisible();
	return calendar;
};

test('a date typed without a year in January is one of last month', async ({ page }) => {
	await page.clock.setFixedTime('2027-01-02T12:00:00+01:00');
	await signIn(page, '/invoices/new?client=1');
	const typed = async (name: string | RegExp, text: string, date: string) => {
		const field = page.getByRole('textbox', { name });
		await field.fill(text);
		await field.blur();
		await expect(field).toHaveValue(date);
	};
	await typed('Factuurdatum', '20-12', '20-12-2026');
	// The number pad of a phone has no dash.
	await typed(/Leverdatum/, '2812', '28-12-2026');
	await typed(/Leverdatum/, '311226', '31-12-2026');
	// The period of a line may lie ahead.
	await line(page, 1).locator('summary').click();
	await typed('t/m', '31-12', '31-12-2027');
});

test('the calendar stays on the screen', async ({ page }) => {
	await signIn(page);
	const places = [
		{ path: '/invoices/new?client=1', field: 't/m', widths: [320, 440, 1100] },
		{ path: '/invoices/new?client=1', field: /Leverdatum/, widths: [480, 899, 1100] },
		{ path: '/invoices/1', field: 'Betaald op', widths: [390, 1280] }
	];
	for (const { path, field, widths } of places) {
		for (const width of widths) {
			await page.setViewportSize({ width, height: 860 });
			await page.goto(path);
			if (field === 't/m') await line(page, 1).locator('summary').click();
			const calendar = await openCalendar(page, field);
			// Nothing lies over it, not even at its edge: once it has scrolled into view.
			const isOnTop = () =>
				calendar.evaluate((element) => {
					const { left, top, height } = element.getBoundingClientRect();
					return element.contains(document.elementFromPoint(left + 4, top + height / 2));
				});
			await expect.poll(isOnTop, `${field} at ${width}`).toBe(true);
			const box = (await calendar.boundingBox())!;
			expect(box.x, `${field} at ${width}`).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width, `${field} at ${width}`).toBeLessThanOrEqual(width);
			const wide = await page.evaluate(() => document.documentElement.scrollWidth);
			expect(wide, `${field} at ${width}`).toBeLessThanOrEqual(width);
			// Sunday, the last column, lies inside it as well.
			const sunday = (await calendar.getByRole('button', { name: /^7 / }).boundingBox())!;
			expect(sunday.x + sunday.width).toBeLessThan(box.x + box.width);
		}
	}
});

test('on a small phone the whole calendar is above the menu', async ({ browser }) => {
	const context = await browser.newContext({
		...devices['iPhone SE'],
		viewport: { width: 375, height: 667 },
		locale: 'nl-NL'
	});
	const page = await context.newPage();
	await signIn(page, '/invoices/new?client=1');
	const calendar = await openCalendar(page, /Leverdatum/);
	const menu = page.getByRole('navigation', { name: 'Hoofdmenu' });
	await expect(async () => {
		const [box, below] = [(await calendar.boundingBox())!, (await menu.boundingBox())!];
		expect(box.y).toBeGreaterThanOrEqual(0);
		expect(box.y + box.height).toBeLessThanOrEqual(below.y);
	}).toPass({ timeout: 5000 });

	// Choosing a day does not bring up the number pad.
	await calendar.getByRole('button', { name: /^28 / }).tap();
	await expect(page.getByRole('textbox', { name: /Leverdatum/ })).toHaveValue(/^28-/);
	await expect(
		dateField(page, /Leverdatum/).getByRole('button', { name: 'Kalender' })
	).toBeFocused();
	await context.close();
});

test.describe('without JavaScript, on a phone', () => {
	test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });

	test('a quick choice and typed dates are saved', async ({ page }) => {
		await page.goto('/login');
		await page.getByLabel('Wachtwoord').fill(password);
		await page.getByRole('button', { name: 'Inloggen' }).click();
		await page.goto('/invoices/new?client=1');
		const first = line(page, 1);
		await first.getByLabel('Omschrijving').fill('Abonnement');
		await first.getByLabel('Prijs').fill('300,00');
		await first.locator('summary').click();
		await first.getByLabel('Snelle keuze').selectOption(`${year}-1`);
		await save(page);
		await expect(page.getByRole('article')).toContainText(
			`Periode: 1 januari t/m 31 maart ${year}`
		);

		await page.getByRole('link', { name: 'Wijzigen', exact: true }).click();
		await line(page, 1).locator('summary').click();
		await expect(line(page, 1).getByLabel('t/m')).toHaveValue(`31-03-${year}`);
		await line(page, 1)
			.getByLabel('t/m')
			.fill(`01-01-${year - 1}`);
		await save(page);
		// The field with the mistake is shown, not hidden away.
		await expect(page.getByText('Deze datum ligt voor de begindatum.')).toBeVisible();
	});

	test('the screen is no wider than the phone', async ({ page }) => {
		await page.goto('/login');
		await page.getByLabel('Wachtwoord').fill(password);
		await page.getByRole('button', { name: 'Inloggen' }).click();
		await page.goto('/invoices/new?client=1');
		await line(page, 1).locator('summary').click();
		const width = await page.evaluate(() => document.documentElement.scrollWidth);
		expect(width).toBeLessThanOrEqual(390);
	});
});
