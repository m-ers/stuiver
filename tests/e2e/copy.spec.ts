import { expect, test, type Browser, type Page } from '@playwright/test';

// Copying an invoice or a cost, and sharing an invoice from a phone. The tests depend on
// each other's result, so they run in order and stop at the first failure.
test.describe.configure({ mode: 'serial' });

const password = 'correct paard batterij';
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(new Date());
const todayTyped = today.split('-').reverse().join('-');
const year = today.slice(0, 4);

async function signIn(page: Page, path = '/') {
	await page.goto('/login');
	await page.getByLabel('Wachtwoord').fill(password);
	await page.getByRole('button', { name: 'Inloggen' }).click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();
	if (path !== '/') await page.goto(path);
}

const save = (page: Page) => page.getByRole('button', { name: 'Opslaan' }).click();
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('a new installation with an issued invoice', async ({ page }) => {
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

	await page.goto('/invoices/new?client=1');
	await page.getByLabel('Omschrijving').fill('Onderhoud website');
	await page.getByLabel('Prijs').fill('85,00');
	await page.getByLabel('Referentie').fill('Order 7');
	await save(page);
	await button(page, 'Factuur aanmaken').click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Factuur ${year}-0001`);
});

test('an invoice is copied into a new draft', async ({ page }) => {
	await signIn(page, '/invoices/1');
	await button(page, 'Kopiëren').click();
	await page.waitForURL(/\/invoices\/2\?done=copied$/);
	await expect(page.getByText('De kopie staat klaar als concept.')).toBeVisible();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Conceptfactuur');
	await expect(page.getByRole('article')).toContainText('Onderhoud website');
	await expect(page.getByRole('article')).not.toContainText('Order 7');

	await page.getByRole('link', { name: 'Wijzigen', exact: true }).click();
	await expect(page.getByLabel('Factuurdatum')).toHaveValue(todayTyped);
	await expect(page.getByLabel('Klant')).toHaveValue('Bakkerij De Korenbloem');
	await expect(page.getByLabel('Prijs')).toHaveValue('85,00');
});

test('a credit note is not copied', async ({ page }) => {
	await signIn(page, '/invoices/1');
	await button(page, 'Creditfactuur maken').click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Conceptcreditfactuur');
	await expect(button(page, 'Kopiëren')).toHaveCount(0);
	// The invoice it was for can still be copied.
	await page.goto('/invoices/1');
	await expect(button(page, 'Kopiëren')).toBeVisible();
});

test('a cost is copied into a form, and saved only when the user saves', async ({ page }) => {
	await signIn(page, '/costs/new');
	await page.getByLabel('Datum', { exact: true }).fill(`01-01-${year}`);
	await page.getByLabel('Leverancier').fill('Bruna');
	await page.getByLabel('Bedrag inclusief btw').fill('12,10');
	await page.getByLabel('Categorie').selectOption({ label: 'Kantoorartikelen' });
	await page.getByLabel('Omschrijving').fill('Printpapier');
	await page.locator('input[type=file]').setInputFiles({
		name: 'bon.pdf',
		mimeType: 'application/pdf',
		buffer: Buffer.from('%PDF-1.4\n%%EOF')
	});
	await save(page);
	await page.waitForURL(/\/costs\?done=added&id=\d+$/);

	await page.goto('/costs/1');
	await page.getByRole('link', { name: 'Kopiëren' }).click();
	await page.waitForURL(/\/costs\/new\?copy=1$/);
	await expect(page.getByLabel('Datum', { exact: true })).toHaveValue(todayTyped);
	await expect(page.getByLabel('Leverancier')).toHaveValue('Bruna');
	await expect(page.getByLabel('Bedrag inclusief btw')).toHaveValue('12,10');
	await expect(page.getByLabel('Omschrijving')).toHaveValue('Printpapier');
	await expect(page.getByText('bon.pdf')).toHaveCount(0);

	// Going back stores nothing.
	await page.getByRole('link', { name: 'Annuleren' }).click();
	await page.waitForURL(/\/costs\/1$/);
	await page.goto('/costs');
	await expect(page.getByRole('link', { name: /Bruna/ })).toHaveCount(1);

	await page.goto('/costs/new?copy=1');
	await save(page);
	await page.waitForURL(/\/costs\?done=added&id=\d+$/);
	await expect(page.getByRole('link', { name: /Bruna/ })).toHaveCount(2);
	await page.goto('/costs/2');
	await expect(page.getByRole('button', { name: /^Bon toevoegen/ })).toBeVisible();
});

type Shared = { name: string; type: string; start: string };

/** A phone whose share sheet is stood in for: it notes what it is given. */
async function phone(browser: Browser, baseURL: string, answer: 'takes' | 'refuses' | 'none') {
	const context = await browser.newContext({
		baseURL,
		viewport: { width: 390, height: 844 },
		isMobile: true,
		hasTouch: true
	});
	await context.addInitScript((answer) => {
		const define = (name: string, value: unknown) =>
			Object.defineProperty(navigator, name, { value, configurable: true });
		define('canShare', answer === 'none' ? undefined : () => true);
		define(
			'share',
			answer === 'none'
				? undefined
				: async ({ files }: { files: File[] }) => {
						if (answer === 'refuses') throw new DOMException('no', 'NotAllowedError');
						const file = files[0]!;
						(window as unknown as { shared: unknown }).shared = {
							name: file.name,
							type: file.type,
							start: await file.slice(0, 5).text()
						};
					}
		);
	}, answer);
	return context;
}

test('on a phone the PDF goes to the share sheet', async ({ browser, baseURL }) => {
	const context = await phone(browser, baseURL!, 'takes');
	const page = await context.newPage();
	const elsewhere: string[] = [];
	page.on('request', (request) => {
		if (!request.url().startsWith(baseURL!)) elsewhere.push(request.url());
	});
	await signIn(page, '/invoices/1');
	await button(page, 'Delen').click();
	await expect
		.poll(() => page.evaluate(() => (window as unknown as { shared?: Shared }).shared))
		.toEqual({ name: `Factuur ${year}-0001.pdf`, type: 'application/pdf', start: '%PDF-' });
	expect(elsewhere).toEqual([]);

	// A draft is not an invoice yet: there is nothing to send.
	await page.goto('/invoices/2');
	await expect(page.getByRole('link', { name: 'Pdf bekijken' })).toBeVisible();
	await page.waitForLoadState('networkidle');
	await expect(button(page, 'Delen')).toHaveCount(0);
	await context.close();
});

test('where sharing fails or is not there, the PDF can still be had', async ({
	browser,
	baseURL
}) => {
	const refusing = await phone(browser, baseURL!, 'refuses');
	let page = await refusing.newPage();
	await signIn(page, '/invoices/1');
	const download = page.waitForEvent('download');
	await button(page, 'Delen').click();
	expect((await download).suggestedFilename()).toBe(`Factuur ${year}-0001.pdf`);
	await refusing.close();

	const without = await phone(browser, baseURL!, 'none');
	page = await without.newPage();
	await signIn(page, '/invoices/1');
	await page.waitForLoadState('networkidle');
	await expect(page.getByRole('link', { name: 'Pdf bekijken' })).toBeVisible();
	await expect(button(page, 'Delen')).toHaveCount(0);
	await without.close();
});

test('with a mouse there is no share button', async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator, 'canShare', { value: () => true });
		Object.defineProperty(navigator, 'share', { value: async () => {} });
	});
	await signIn(page, '/invoices/1');
	await page.waitForLoadState('networkidle');
	await expect(button(page, 'Delen')).toHaveCount(0);
});
