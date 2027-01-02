import { expect, test, type Browser, type Page } from '@playwright/test';

test.describe.configure({ mode: 'serial' });

const password = 'contacts-test-password';
// This year in the Netherlands, as the app has it, wherever the tests run.
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(new Date());
const year = today.slice(0, 4);

async function signIn(page: Page, path = '/') {
	await page.goto('/login');
	await page.getByLabel('Wachtwoord').fill(password);
	await page.getByRole('button', { name: 'Inloggen' }).click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();
	if (path !== '/') await page.goto(path);
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const save = (page: Page) => button(page, 'Opslaan').click();
const row = (page: Page, name: string) => page.locator('main li a', { hasText: name });
const contactLink = async (page: Page, name: string) =>
	(await row(page, name).getAttribute('href'))!;

/** A visit without JavaScript, signed in as the given page is. */
async function plainPage(browser: Browser, page: Page) {
	const context = await browser.newContext({
		javaScriptEnabled: false,
		storageState: await page.context().storageState(),
		baseURL: test.info().project.use.baseURL,
		viewport: { width: 390, height: 844 }
	});
	return context.newPage();
}

async function addCost(page: Page, supplier: string, amount: string, invoice = false) {
	await page.goto('/costs/new');
	if (invoice) await page.getByRole('radio', { name: 'Inkoopfactuur' }).check();
	await page.getByLabel('Leverancier', { exact: true }).fill(supplier);
	await page.getByLabel(/^Bedrag/).fill(amount);
	await page.getByLabel('Categorie').selectOption({ label: 'Kantoorartikelen' });
	await save(page);
	await expect(page.getByText('De kosten zijn opgeslagen.')).toBeVisible();
}

test('a new supplier becomes a contact, and a contact needs only a name', async ({ page }) => {
	await page.goto('/');
	await page.getByLabel('Naam', { exact: true }).fill('Sam');
	await page.getByLabel('Wachtwoord', { exact: true }).fill(password);
	await page.getByLabel('Wachtwoord herhalen').fill(password);
	await button(page, 'Account aanmaken').click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();

	await addCost(page, 'Drukkerij Én', '121', true);
	// Typed another way, it is the same one.
	await addCost(page, 'drukkerij en', '24,20');
	await page.goto('/contacts/new');
	await page.getByLabel('Naam', { exact: true }).fill('Bakkerij Jansen');
	await save(page);
	await expect(page.getByRole('heading', { level: 1, name: 'Bakkerij Jansen' })).toBeVisible();
	await expect(page.getByText('Nog geen facturen of kosten.')).toBeVisible();

	await page.getByRole('navigation', { name: 'Hoofdmenu' }).getByText('Contacten').click();
	await expect(page.locator('main li a .name')).toHaveText(['Bakkerij Jansen', 'Drukkerij Én']);
	// What is owed to the supplier; nothing to say about the other.
	await expect(row(page, 'Drukkerij').locator('.pay')).toContainText('€ 121,00');
	await expect(row(page, 'Drukkerij').locator('.receive')).toHaveText('');
	await expect(row(page, 'Bakkerij').locator('.pay')).toHaveText('');
});

test('an invoice asks for the address only when it is issued', async ({ page }) => {
	await signIn(page, '/settings/company');
	await page.getByLabel('Bedrijfsnaam').fill('Studio Sam');
	await page.getByLabel('Straat en huisnummer').fill('Straat 1');
	await page.getByLabel('Postcode').fill('1234 AB');
	await page.getByLabel('Plaats').fill('Utrecht');
	await page.getByLabel('KvK-nummer').fill('12345678');
	await save(page);
	await page.goto('/settings/vat');
	await page.getByLabel('Btw-identificatienummer').fill('NL001234567B01');
	await save(page);
	await page.goto('/settings/payment');
	await page.getByLabel('IBAN').fill('NL91ABNA0417164300');
	await save(page);

	// The invoice suggests from the same list, the supplier included.
	await page.goto('/invoices/new');
	await page.getByLabel('Klant').click();
	await expect(page.getByRole('listbox').getByRole('option')).toHaveText([
		'Bakkerij Jansen',
		'Drukkerij Én'
	]);
	await page.getByRole('option', { name: 'Drukkerij Én' }).click();
	await page.getByLabel('Omschrijving').fill('Werk');
	await page.getByLabel('Prijs').fill('100');
	await save(page);
	await expect(
		page.getByText(
			'De gegevens van de klant zijn niet compleet. Ontbreekt: adres, postcode en plaats.'
		)
	).toBeVisible();
	await page.getByRole('link', { name: 'Contact wijzigen' }).click();
	await page.getByLabel('Straat en huisnummer').fill('Persweg 3');
	await page.getByLabel('Postcode').fill('1234 AB');
	await page.getByLabel('Plaats').fill('Amersfoort');
	await save(page);
	await button(page, 'Factuur aanmaken').click();
	const question = page.getByRole('dialog');
	if (await question.isVisible()) await question.getByRole('button').last().click();
	await expect(page.locator('.badge')).toHaveText('Open');
});

test('the page of a contact shows both sides, and starts a new invoice or cost', async ({
	page
}) => {
	await signIn(page, '/contacts');
	await row(page, 'Drukkerij').click();
	const facts = page.locator('dl.facts');
	await expect(facts).toContainText('Te ontvangen € 121,00');
	await expect(facts).toContainText('Te betalen € 121,00');
	await expect(facts).toContainText(`Omzet ${year} € 100,00`);
	await expect(facts).toContainText(`Kosten ${year} € 120,00`);
	await expect(page.getByRole('heading', { level: 2, name: 'Facturen' })).toBeVisible();
	await expect(page.getByRole('heading', { level: 2, name: 'Kosten' })).toBeVisible();
	await expect(page.getByText('Contact verwijderen')).toHaveCount(0);

	await page.getByRole('link', { name: 'Kosten toevoegen' }).click();
	await expect(page.getByLabel('Leverancier', { exact: true })).toHaveValue('Drukkerij Én');
	await expect(page.getByLabel('Categorie')).toHaveValue('office');
	await page.getByRole('link', { name: 'Annuleren' }).click();
	await page.getByRole('link', { name: 'Nieuwe factuur' }).click();
	await expect(page.getByLabel('Klant')).toHaveValue('Drukkerij Én');
});

test('a renamed contact is renamed on its costs, not on an issued invoice', async ({ page }) => {
	await signIn(page, '/contacts');
	await row(page, 'Drukkerij').click();
	await page.getByRole('link', { name: 'Wijzigen', exact: true }).click();
	await page.getByLabel('Naam', { exact: true }).fill('Drukkerij Eén');
	await save(page);
	await page.goto('/costs');
	await expect(page.locator('li .supplier')).toHaveText(['Drukkerij Eén', 'Drukkerij Eén']);
	await page.goto('/invoices');
	await expect(page.locator('li .client')).toHaveText(['Drukkerij Én']);
});

test('the list is searched and sorted, also without JavaScript', async ({ page, browser }) => {
	await signIn(page, '/contacts');
	await page.getByRole('searchbox').fill('bakk');
	await expect(page.locator('main li a')).toHaveCount(1);
	await expect(page).toHaveURL(/\?q=bakk$/);
	await page.getByRole('searchbox').fill('');
	await page.getByRole('link', { name: 'Te betalen' }).click();
	await expect(page.locator('main li a .name')).toHaveText(['Drukkerij Eén', 'Bakkerij Jansen']);

	const plain = await plainPage(browser, page);
	await plain.goto('/contacts');
	await plain.getByRole('searchbox').fill('druk');
	await plain.getByRole('searchbox').press('Enter');
	await expect(plain.locator('main li a .name')).toHaveText(['Drukkerij Eén']);
	await plain.context().close();
});

test('two contacts are merged after a clear question', async ({ page, browser }) => {
	// The same business, entered twice under different names.
	await signIn(page);
	await addCost(page, 'Drukkerij een BV', '12,10');
	await page.goto('/contacts');
	const keep = await contactLink(page, 'Drukkerij Eén');
	await page.goto(keep);
	await page.getByRole('link', { name: 'Samenvoegen' }).click();
	// Without a choice, or with a name that can be several, it says what is missing.
	await button(page, 'Verder').click();
	await expect(page.getByText('Kies een contact.')).toBeVisible();
	await page.getByPlaceholder('Zoek een contact').fill('een bv');
	await page.getByRole('option', { name: 'Drukkerij een BV' }).click();
	await button(page, 'Verder').click();
	const question = page.getByRole('dialog');
	await expect(question).toContainText('Drukkerij een BV samenvoegen met Drukkerij Eén?');
	await expect(question).toContainText('Naar Drukkerij Eén: 1 kostenpost.');
	await expect(question).toContainText('Dit kan niet ongedaan worden gemaakt.');
	await question.getByRole('link', { name: 'Annuleren' }).click();
	await page.goto('/contacts');
	await expect(page.locator('main li a')).toHaveCount(3);

	// Without JavaScript the question stands on the page.
	const plain = await plainPage(browser, page);
	await plain.goto(`${keep}/merge`);
	await plain.getByLabel('Samenvoegen met Drukkerij Eén').selectOption('Drukkerij een BV');
	await button(plain, 'Verder').click();
	await expect(plain.getByRole('heading', { level: 2 })).toContainText('samenvoegen met');
	await button(plain, 'Ja, samenvoegen').click();
	await expect(plain).toHaveURL(new RegExp(`${keep}$`));
	await expect(plain.locator('main li .date')).toHaveCount(4);
	await plain.context().close();
	await page.goto('/contacts');
	await expect(page.locator('main li a')).toHaveCount(2);
});

test('a form left open keeps its cost with a contact that was renamed since', async ({
	page,
	browser
}) => {
	await signIn(page);
	await addCost(page, 'Praxsi', '5');
	await page.goto('/costs');
	await row(page, 'Praxsi').click();
	await page.getByRole('link', { name: 'Wijzigen', exact: true }).click();
	await expect(page).toHaveURL(/edit$/);
	const open = page.url();
	const plain = await plainPage(browser, page);
	await plain.goto(open);

	const other = await page.context().newPage();
	await other.goto('/contacts');
	await other.locator('main li a', { hasText: 'Praxsi' }).click();
	await other.getByRole('link', { name: 'Wijzigen', exact: true }).click();
	await other.getByLabel('Naam', { exact: true }).fill('Praxis');
	await save(other);
	await expect(other.getByRole('heading', { level: 1, name: 'Praxis' })).toBeVisible();

	// First a mistake, so that the form comes back and is sent a second time.
	await plain.getByLabel(/^Bedrag/).fill('');
	await save(plain);
	await plain.getByLabel(/^Bedrag/).fill('6');
	await save(plain);
	await expect(plain.getByRole('heading', { level: 1, name: 'Praxis' })).toBeVisible();
	await plain.context().close();
	await other.goto('/contacts');
	await expect(other.locator('main li a', { hasText: 'Praxsi' })).toHaveCount(0);
});

test('a contact that was only made for a cost goes with it', async ({ page }) => {
	await signIn(page);
	await addCost(page, 'Bol.cm', '5');
	await row(page, 'Bol.cm').click();
	await button(page, 'Kosten verwijderen').click();
	await button(page, 'Ja, verwijderen').click();
	await expect(page.getByText('De kosten zijn verwijderd.')).toBeVisible();
	await page.goto('/contacts');
	await expect(row(page, 'Praxis')).toHaveCount(1);
	await expect(row(page, 'Bol.cm')).toHaveCount(0);
});

test('a contact that cannot be saved or is left by accident keeps what was typed', async ({
	page
}) => {
	await signIn(page, '/contacts');
	await page.getByRole('link', { name: 'Nieuw contact' }).click();
	const name = page.getByLabel('Naam', { exact: true });
	await name.fill('Slagerij Smit');
	await page.route('**/contacts/new**', (route) =>
		route.request().method() === 'POST' ? route.abort() : route.continue()
	);
	await save(page);
	await expect(page.getByRole('alert')).toContainText('Opslaan is niet gelukt.');
	await page.getByRole('link', { name: 'Contacten' }).first().click();
	const question = page.getByRole('dialog', { name: 'Weggaan zonder opslaan?' });
	await question.getByRole('button', { name: 'Verder invullen' }).click();
	await expect(name).toHaveValue('Slagerij Smit');

	await page.unroute('**/contacts/new**');
	await save(page);
	await expect(page.getByRole('heading', { level: 1, name: 'Slagerij Smit' })).toBeVisible();
	await expect(question).toHaveCount(0);
});

test('the old addresses lead to the new ones', async ({ page }) => {
	await signIn(page, '/clients?q=bakkerij');
	await expect(page).toHaveURL(/\/contacts\?q=bakkerij$/);
	await page.goto('/clients/new?for=invoice');
	await expect(page).toHaveURL(/\/contacts\/new\?for=invoice$/);
});

test('the screens fit a phone and fill a wide screen', async ({ page }) => {
	await signIn(page, '/contacts');
	const one = await contactLink(page, 'Drukkerij');
	const other = await contactLink(page, 'Bakkerij');
	const paths = [
		'/contacts',
		one,
		other,
		`${one}/merge`,
		`${one}/merge?with=${other.split('/')[2]}`
	];
	for (const width of [390, 320, 1440]) {
		await page.setViewportSize({ width, height: 900 });
		for (const path of paths) {
			await page.goto(path);
			const beyond = await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth
			);
			expect(beyond, `${path} at ${width}`).toBeLessThanOrEqual(0);
			if (width < 1440) continue;
			const room = await page.locator('main').evaluate((main) => {
				const edge =
					main.getBoundingClientRect().right - parseFloat(getComputedStyle(main).paddingRight);
				const boxes = [...main.querySelectorAll('.card, .group, .list')].map(
					(element) => element.getBoundingClientRect().right
				);
				return boxes.length ? Math.round(edge - Math.max(...boxes)) : 0;
			});
			expect(room, path).toBeLessThanOrEqual(2);
		}
	}
});
