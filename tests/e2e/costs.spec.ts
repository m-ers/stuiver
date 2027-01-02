import { expect, test, type Page } from '@playwright/test';

// One installation in which a small business enters its first costs. The tests depend on
// each other's result, so they run in order and stop at the first failure.
test.describe.configure({ mode: 'serial' });

const password = 'correct paard batterij';

// A picture of one point, standing in for the photo of a receipt.
const photo = {
	name: 'bon bruna.png',
	mimeType: 'image/png',
	buffer: Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
		'base64'
	)
};

async function signIn(page: Page, path = '/') {
	await page.goto('/login');
	await page.getByLabel('Wachtwoord').fill(password);
	await page.getByRole('button', { name: 'Inloggen' }).click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();
	if (path !== '/') await page.goto(path);
}

const pathOf = (page: Page) => new URL(page.url()).pathname;
const save = (page: Page) => page.getByRole('button', { name: 'Opslaan' }).click();
const row = (page: Page, supplier: string) =>
	page.getByRole('link', { name: new RegExp(supplier) });
/** The suppliers in the list, from top to bottom. */
const suppliers = (page: Page) => page.locator('li .supplier').allTextContents();

/** Fills the form of a cost; what is left out keeps its value. */
async function fill(
	page: Page,
	values: {
		supplier?: string;
		amount?: string;
		vat?: string;
		category?: string;
		description?: string;
	}
) {
	if (values.supplier !== undefined) await page.getByLabel('Leverancier').fill(values.supplier);
	if (values.amount !== undefined) {
		await page.getByLabel('Bedrag inclusief btw').fill(values.amount);
	}
	if (values.vat !== undefined) {
		await page.getByLabel('Btw', { exact: true }).selectOption({ label: values.vat });
	}
	if (values.category !== undefined) {
		await page.getByLabel('Categorie').selectOption({ label: values.category });
	}
	if (values.description !== undefined) {
		await page.getByLabel('Omschrijving').fill(values.description);
	}
}

/** A day as it is typed, "23-12-2026", `days` from today in the Netherlands. */
const day = (days = 0) =>
	new Intl.DateTimeFormat('nl-NL', {
		timeZone: 'Europe/Amsterdam',
		day: '2-digit',
		month: '2-digit',
		year: 'numeric'
	}).format(Date.now() + days * 86_400_000);

test('a new installation: account', async ({ page }) => {
	await page.goto('/');
	await page.getByLabel('Naam', { exact: true }).fill('Sam');
	await page.getByLabel('Wachtwoord', { exact: true }).fill(password);
	await page.getByLabel('Wachtwoord herhalen').fill(password);
	await page.getByRole('button', { name: 'Account aanmaken' }).click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();
});

test('nothing about costs can be seen without signing in', async ({ page }) => {
	for (const path of ['/costs', '/costs/new', '/costs/1', '/costs/1/edit', '/costs/1/receipt']) {
		await page.goto(path);
		expect(pathOf(page), path).toBe('/login');
	}
});

test('a cost is entered with the photo of its receipt', async ({ page }) => {
	await signIn(page);
	await page
		.getByRole('navigation', { name: 'Hoofdmenu' })
		.getByRole('link', { name: 'Kosten' })
		.click();
	await expect(page.getByText('Nog geen kosten.')).toBeVisible();
	await page.getByRole('link', { name: 'Kosten toevoegen' }).click();

	// Saving an empty form says what is missing and keeps what was typed.
	await fill(page, { description: 'Printpapier' });
	await save(page);
	await expect(page.getByText('Vul een leverancier in.')).toBeVisible();
	await expect(page.getByText('Vul een bedrag in.')).toBeVisible();
	await expect(page.getByText('Kies een categorie.')).toBeVisible();
	await expect(page.getByLabel('Omschrijving')).toHaveValue('Printpapier');

	// The VAT is worked out from the amount on the receipt: € 12,10 holds € 2,10 at 21%.
	await fill(page, { supplier: 'Bruna', amount: '12,10', category: 'Kantoorartikelen' });
	await expect(page.getByText(/Waarvan €\s2,10 btw\./)).toBeVisible();
	await fill(page, { vat: '9%' });
	await expect(page.getByText(/Waarvan €\s1,00 btw\./)).toBeVisible();
	await fill(page, { vat: '21%' });

	await page.getByLabel('Foto of pdf kiezen').setInputFiles(photo);
	await expect(page.getByText('bon bruna.png')).toBeVisible();
	await save(page);

	await expect(page.getByText('De kosten zijn opgeslagen.')).toBeVisible();
	await expect(row(page, 'Bruna')).toContainText('12,10');
	await expect(row(page, 'Bruna').getByLabel('Met bon')).toBeVisible();

	await row(page, 'Bruna').click();
	await expect(page.getByRole('heading', { name: 'Bruna' })).toBeVisible();
	await expect(page.getByText('Bedrag zonder btw')).toBeVisible();
	await expect(page.getByText(/€\s10,00/)).toBeVisible();
	await expect(page.getByRole('img', { name: 'Bon van Bruna' })).toBeVisible();

	// The receipt comes back as the picture it is.
	const receipt = await page.request.get(`${pathOf(page)}/receipt`);
	expect(receipt.headers()['content-type']).toBe('image/png');
	// Stuiver itself may show it in a frame, as it does with a PDF; nobody else may.
	expect(receipt.headers()['x-frame-options']).toBe('SAMEORIGIN');
	expect(Buffer.compare(await receipt.body(), photo.buffer)).toBe(0);
});

test('a known supplier is picked from a list that narrows while typing', async ({ page }) => {
	await signIn(page, '/costs/new');
	const supplier = page.getByRole('combobox', { name: 'Leverancier' });
	const list = page.getByRole('listbox', { name: 'Leverancier' });
	const category = page.getByLabel('Categorie');

	// It opens on focus, and finds a name by any part of it, whatever the capitals or accents.
	await supplier.focus();
	await expect(list.getByRole('option')).toHaveText(['Bruna']);
	await supplier.fill('ÚN');
	await expect(list.getByRole('option')).toHaveText(['Bruna']);

	// A new name is simply typed: nothing fits, and Enter does not swap it for another.
	await supplier.fill('Praxis');
	await expect(list).toBeHidden();
	await supplier.fill('br');
	await supplier.press('Enter');
	await expect(supplier).toHaveValue('br');

	// Picking one with the keyboard fills in what was entered for them last.
	await supplier.fill('br');
	await supplier.press('ArrowDown');
	await supplier.press('Enter');
	await expect(supplier).toHaveValue('Bruna');
	await expect(list).toBeHidden();
	await expect(category).toHaveValue('office');

	// Another name takes that back; a category that was chosen by hand stays.
	await supplier.fill('Praxis');
	await supplier.press('Tab');
	await expect(category).toHaveValue('');
	await category.selectOption('travel');
	await supplier.fill('bru');
	await page.getByRole('option', { name: 'Bruna' }).click();
	await expect(supplier).toHaveValue('Bruna');
	await expect(category).toHaveValue('travel');
});

test('without JavaScript the supplier and the kind of cost are plain fields', async ({
	browser,
	baseURL
}) => {
	const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto('/login');
	await page.getByLabel('Wachtwoord').fill(password);
	await page.getByRole('button', { name: 'Inloggen' }).click();
	await page.goto('/costs/new');
	await expect(page.getByRole('combobox', { name: 'Leverancier' })).toHaveCount(0);
	await expect(page.getByRole('textbox', { name: 'Leverancier' })).toBeEditable();
	await page.getByRole('radio', { name: 'Inkoopfactuur' }).check();
	await expect(page.getByRole('radio', { name: 'Inkoopfactuur' })).toBeChecked();
	await context.close();
});

test('a file that is no photo or PDF is refused as a receipt', async ({ page }) => {
	await signIn(page, '/costs/new');
	await fill(page, { supplier: 'NS', amount: '26,80', vat: '9%', category: 'Reiskosten' });
	await page.getByLabel('Foto of pdf kiezen').setInputFiles({
		name: 'bon.jpg',
		mimeType: 'image/jpeg',
		buffer: Buffer.from('<script>alert(1)</script>')
	});
	await save(page);
	await expect(page.getByText('Kies een foto (jpg, png of webp) of een pdf.')).toBeVisible();
	expect(pathOf(page)).toBe('/costs/new');

	// Without the file it is saved.
	await page.getByRole('button', { name: 'Bon weghalen' }).click();
	await save(page);
	await expect(row(page, 'NS')).toContainText('26,80');
	await expect(row(page, 'NS').getByLabel('Met bon')).toHaveCount(0);
});

test('for an invoice from abroad the VAT is owed here', async ({ page }) => {
	await signIn(page, '/costs/new');
	await fill(page, {
		supplier: 'Hetzner',
		amount: '100',
		vat: 'Buitenland, binnen de EU',
		category: 'Software en abonnementen',
		description: 'Hosting'
	});
	await expect(page.getByText(/U geeft €\s21,00 btw aan en trekt die weer af\./)).toBeVisible();
	await save(page);

	await row(page, 'Hetzner').click();
	await expect(page.getByText('Btw, aangeven en aftrekken')).toBeVisible();
	await expect(page.getByText(/€\s21,00/)).toBeVisible();
	await expect(page.getByRole('button', { name: /^Bon toevoegen/ })).toBeVisible();
});

test('choosing a supplier fills in their VAT, but not over a choice made by hand', async ({
	page
}) => {
	await signIn(page, '/costs/new');
	const supplier = page.getByRole('combobox', { name: 'Leverancier' });
	const vat = page.getByLabel('Btw', { exact: true });
	await supplier.fill('hetzner');
	await supplier.press('Tab');
	await expect(vat).toHaveValue('eu');
	await expect(page.getByLabel('Categorie')).toHaveValue('software');
	await supplier.fill('Praxis');
	await supplier.press('Tab');
	await expect(vat).toHaveValue('high');

	await vat.selectOption('low');
	await supplier.fill('Hetzner');
	await supplier.press('Tab');
	await expect(vat).toHaveValue('low');
});

test('the list of costs can be searched and sorted', async ({ page }) => {
	await signIn(page, '/costs');
	// The newest first; all three are of today, so the last one entered leads.
	expect(await suppliers(page)).toEqual(['Hetzner', 'NS', 'Bruna']);
	await expect(page.getByText('3 posten')).toBeVisible();
	await expect(page.getByText(/€\s138,90/)).toBeVisible();

	await page.getByRole('link', { name: 'Bedrag' }).click();
	await expect.poll(() => suppliers(page)).toEqual(['Hetzner', 'NS', 'Bruna']);
	await page.getByRole('link', { name: 'Bedrag' }).click();
	await expect.poll(() => suppliers(page)).toEqual(['Bruna', 'NS', 'Hetzner']);
	await page.getByRole('link', { name: 'Leverancier' }).click();
	await expect.poll(() => suppliers(page)).toEqual(['Bruna', 'Hetzner', 'NS']);

	await page.getByRole('searchbox').fill('reiskosten');
	await expect.poll(() => suppliers(page)).toEqual(['NS']);
	await expect(page.getByText('1 post')).toBeVisible();
	await page.getByRole('searchbox').fill('niets');
	await expect(page.getByText('Geen kosten gevonden.')).toBeVisible();
});

test('the calendar is put away when the keyboard goes on to the next field', async ({ page }) => {
	await signIn(page, '/costs/new');
	const toggle = page.getByRole('button', { name: 'Kalender' });
	await toggle.press('Enter');
	const calendar = page.locator('.field').getByRole('group');
	await page.keyboard.press('Tab');
	await expect(calendar.getByRole('button', { name: 'Vorige maand' })).toBeFocused();
	// From the last day that can be chosen.
	await calendar.locator('button:enabled').last().focus();
	await page.keyboard.press('Tab');
	await expect(calendar).toHaveCount(0);
	await expect(page.locator('main :focus')).toBeVisible();
});

test('the list of costs can be narrowed down to a period', async ({ page }) => {
	await signIn(page, '/costs');
	// A period without costs is empty, one with today in it holds them all.
	const year = Number(day().slice(-4));
	await page.goto(`/costs?period=${year - 1}-y`);
	await expect(page.getByText('Geen kosten gevonden.')).toBeVisible();
	const picker = page.locator('summary', { hasText: 'Periode' });
	await expect(picker).toContainText(`Jaar ${year - 1}`);

	await picker.click();
	await page.getByRole('button', { name: 'Volgend jaar' }).click();
	await page.getByRole('link', { name: `Heel ${year}` }).click();
	await expect(page).toHaveURL(new RegExp(`period=${year}-y`));
	await expect(page.locator('.totals')).toContainText('3 posten');
	await expect(page.locator('.totals')).toContainText(/Met btw\s*€\s138,90/);
});

test('a cost is changed, and its receipt taken away', async ({ page }) => {
	await signIn(page, '/costs');
	await row(page, 'Bruna').click();
	await page.getByRole('link', { name: 'Wijzigen' }).click();
	await expect(page.getByLabel('Bedrag inclusief btw')).toHaveValue('12,10');
	await expect(page.getByRole('link', { name: 'bon bruna.png' })).toBeVisible();

	await fill(page, { amount: '24,20' });
	await page.getByRole('button', { name: 'Bon weghalen' }).click();
	await save(page);

	await expect(page.getByText(/€\s24,20/)).toBeVisible();
	await expect(page.getByText(/€\s20,00/)).toBeVisible();
	await expect(page.getByRole('button', { name: /^Bon toevoegen/ })).toBeVisible();
	expect((await page.request.get(`${pathOf(page)}/receipt`)).status()).toBe(404);
});

test('that a cost was paid with private money stays when it is changed', async ({ page }) => {
	await signIn(page, '/costs');
	await row(page, 'Hetzner').click();
	await page.getByRole('link', { name: 'Wijzigen' }).click();
	const paidWith = page.getByLabel('Betaald met');
	await expect(paidWith).toHaveValue('business');
	await paidWith.selectOption({ label: 'Privé' });
	await save(page);
	await expect(page.getByText('Privé')).toBeVisible();

	// Changing something else leaves it as it was.
	await page.getByRole('link', { name: 'Wijzigen' }).click();
	await expect(paidWith).toHaveValue('private');
	await fill(page, { description: 'Hosting van de website' });
	await save(page);
	await expect(page.getByText('Hosting van de website')).toBeVisible();
	await expect(page.getByText('Privé')).toBeVisible();
	await page.getByRole('link', { name: 'Wijzigen' }).click();
	await expect(paidWith).toHaveValue('private');
});

test('removing a cost is asked first, and going back is the safe answer', async ({ page }) => {
	await signIn(page, '/costs');
	await row(page, 'NS').click();
	await page.waitForURL(/\/costs\/\d+$/);
	const address = pathOf(page);

	await page.getByRole('button', { name: 'Kosten verwijderen' }).click();
	const question = page.getByRole('dialog', { name: 'Kosten verwijderen' });
	await expect(question).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(question).toBeHidden();
	expect(pathOf(page)).toBe(address);

	await page.getByRole('button', { name: 'Kosten verwijderen' }).click();
	await question.getByRole('button', { name: 'Ja, verwijderen' }).click();
	await expect(page.getByText('De kosten zijn verwijderd.')).toBeVisible();
	expect(await suppliers(page)).toEqual(['Hetzner', 'Bruna']);
	expect((await page.request.get(address)).status()).toBe(404);
});

test('in the small-business scheme VAT from abroad is still owed, also after a change', async ({
	page
}) => {
	await signIn(page, '/settings/company');
	await page.getByLabel('Bedrijfsnaam').fill('Voorbeeld');
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText(/opgeslagen/)).toBeVisible();
	await page.goto('/settings/vat');
	await page.getByRole('radio', { name: /^Kleineondernemersregeling/ }).check();
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText(/opgeslagen/)).toBeVisible();

	await page.goto('/costs/new');
	// No VAT is taken out of a receipt here, so the field is simply "Bedrag".
	await page.getByLabel('Bedrag', { exact: true }).fill('100');
	await fill(page, {
		supplier: 'Figma',
		vat: 'Buitenland, buiten de EU',
		category: 'Software en abonnementen'
	});
	await expect(
		page.getByText(/U geeft €\s21,00 btw aan en kunt die niet aftrekken\./)
	).toBeVisible();
	await save(page);
	await row(page, 'Figma').click();
	await expect(page.getByText('Btw, zelf aangeven')).toBeVisible();

	// Back to normal VAT: changing the old cost does not start deducting.
	await page.goto('/settings/vat');
	await page.getByRole('radio', { name: /^Btw/ }).check();
	await page.getByLabel('Geldt vanaf').fill(day());
	await page.getByLabel(/Btw-id/).fill('NL000099998B57');
	await page.getByRole('button', { name: 'Opslaan' }).click();
	await expect(page.getByText(/opgeslagen/)).toBeVisible();
	await page.goto('/costs');
	await row(page, 'Figma').click();
	await page.getByRole('link', { name: 'Wijzigen' }).click();
	await save(page);
	await page.goto('/costs');
	await row(page, 'Figma').click();
	await expect(page.getByText('Btw, zelf aangeven')).toBeVisible();

	// The receipt decides by its date: VAT is asked from today on, not on one of yesterday.
	await page.goto('/costs/new');
	await expect(page.getByLabel('Bedrag inclusief btw')).toBeVisible();
	await page.getByLabel('Datum').fill(day(-1));
	await expect(page.getByLabel('Bedrag', { exact: true })).toBeVisible();
});

test('a save that does not reach the server keeps the photo and what was typed', async ({
	page
}) => {
	await signIn(page, '/costs/new');
	await page.getByLabel('Foto of pdf kiezen').setInputFiles(photo);
	await fill(page, { supplier: 'Shell', amount: '61,20', category: 'Reiskosten' });

	// The connection drops, as on a train.
	await page.route('**/costs/new**', (route) =>
		route.request().method() === 'POST' ? route.abort() : route.continue()
	);
	await save(page);
	const problem = page.getByText(
		'Opslaan is niet gelukt. Controleer uw verbinding en probeer het opnieuw.'
	);
	await expect(problem).toBeInViewport();
	await expect(page.getByLabel('Leverancier')).toHaveValue('Shell');
	await expect(page.getByLabel('Categorie')).toHaveValue('travel');
	await expect(page.getByRole('img', { name: 'Bon', exact: true })).toBeVisible();

	// With the connection back, trying again saves it with the photo.
	await page.unroute('**/costs/new**');
	await save(page);
	await expect(row(page, 'Shell').getByLabel('Met bon')).toBeVisible();

	// On the page of a cost a file that is refused is not something to keep: nothing is asked.
	await row(page, 'Hetzner').click();
	await expect(page.getByRole('heading', { level: 1, name: 'Hetzner' })).toBeVisible();
	await page
		.locator('input[name="receipt"]')
		.setInputFiles({ name: 'bon.txt', mimeType: 'text/plain', buffer: Buffer.from('geen bon') });
	await expect(page.getByText('Kies een foto (jpg, png of webp) of een pdf.')).toBeVisible();
	await page.getByRole('link', { name: 'Wijzigen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Kosten wijzigen' })).toBeVisible();

	// A photo that is added there and does not arrive is kept, like the one in the form.
	await page.getByRole('link', { name: 'Annuleren' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Hetzner' })).toBeVisible();
	await page.route('**/costs/**', (route) =>
		route.request().method() === 'POST' ? route.abort() : route.continue()
	);
	await page.locator('input[name="receipt"]').setInputFiles(photo);
	await expect(problem).toBeVisible();
	await page.unroute('**/costs/**');
	await page.getByRole('button', { name: 'Opnieuw proberen' }).click();
	await expect(page.getByRole('img', { name: 'Bon van Hetzner' })).toBeVisible();
});

test('a large photo that is saved at once is still made smaller first', async ({ page }) => {
	await signIn(page);
	// A telephone takes a moment for a photo of several megabytes.
	await page.addInitScript(() => {
		const make = window.createImageBitmap.bind(window);
		window.createImageBitmap = (async (...args: Parameters<typeof make>) => {
			await new Promise((done) => setTimeout(done, 800));
			return make(...args);
		}) as typeof make;
	});
	await page.goto('/costs/new');
	const large = await page.evaluate(() => {
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 700;
		const context = canvas.getContext('2d')!;
		const noise = context.createImageData(700, 700);
		for (let i = 0; i < noise.data.length; i++) {
			noise.data[i] = i % 4 === 3 ? 255 : Math.random() * 256;
		}
		context.putImageData(noise, 0, 0);
		return canvas.toDataURL('image/png').split(',')[1]!;
	});
	const buffer = Buffer.from(large, 'base64');
	expect(buffer.length).toBeGreaterThan(600 * 1024);
	await fill(page, { supplier: 'Fotozaak', amount: '9', category: 'Kantoorartikelen' });
	await page
		.getByLabel('Foto of pdf kiezen')
		.setInputFiles({ name: 'groot.png', mimeType: 'image/png', buffer });
	await save(page);
	await row(page, 'Fotozaak').click();
	await expect(page.getByRole('img', { name: 'Bon van Fotozaak' })).toBeVisible();
	const kept = await page.request.get(`${pathOf(page)}/receipt`);
	expect(kept.headers()['content-type']).toBe('image/jpeg');
	expect((await kept.body()).length).toBeLessThan(buffer.length);
});

test('a half-filled form is not left by accident', async ({ page }) => {
	await signIn(page, '/costs');
	await page.getByRole('link', { name: 'Kosten toevoegen' }).click();
	const menu = page.getByRole('navigation', { name: 'Hoofdmenu' }).getByText('Facturen');
	const question = page.getByRole('dialog', { name: 'Weggaan zonder opslaan?' });
	const supplier = page.getByRole('combobox', { name: 'Leverancier' });

	// A photo alone is worth asking for.
	await page.getByLabel('Foto of pdf kiezen').setInputFiles(photo);
	await menu.click();
	await question.getByRole('button', { name: 'Verder invullen' }).click();
	await expect(page.getByText('bon bruna.png')).toBeVisible();

	// Closing the tab or loading the page anew: the browser asks.
	await supplier.click();
	await supplier.fill('Praxis');
	const asked = page.waitForEvent('dialog');
	void page.evaluate(() => location.reload());
	const dialog = await asked;
	expect(dialog.type()).toBe('beforeunload');
	await dialog.dismiss();
	await expect(supplier).toHaveValue('Praxis');

	await page.locator('a.back').click();
	await question.getByRole('button', { name: 'Ja, weggaan' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Kosten', exact: true })).toBeVisible();

	// "Annuleren" is an answer already.
	await page.getByRole('link', { name: 'Kosten toevoegen' }).click();
	await supplier.fill('Praxis');
	await page.getByRole('link', { name: 'Annuleren' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Kosten', exact: true })).toBeVisible();
	await expect(question).toHaveCount(0);

	// While a slow save is on its way it can still fail, so leaving is asked. Once it is
	// saved the question is gone.
	await page.getByRole('link', { name: 'Kosten toevoegen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Kosten toevoegen' })).toBeVisible();
	await fill(page, { supplier: 'Traag', amount: '3', category: 'Overig' });
	let arrived = () => {};
	const waiting = new Promise<void>((done) => (arrived = done));
	await page.route('**/costs/new**', async (route) => {
		if (route.request().method() === 'POST') await waiting;
		await route.continue();
	});
	await save(page);
	// What is changed now would not go along, so the fields hold still.
	await page.getByLabel('Omschrijving').focus();
	await page.keyboard.type('te laat');
	await expect(page.getByLabel('Omschrijving')).toHaveValue('');
	await menu.click();
	await expect(question).toBeVisible();
	arrived();
	await expect(page.getByText('De kosten zijn opgeslagen.')).toBeVisible();
	await expect(question).toHaveCount(0);

	// A form that was left while it was on its way does not come back for a mistake in it.
	await page.getByRole('link', { name: 'Kosten toevoegen' }).click();
	await supplier.fill('Toch niet');
	const held = new Promise<void>((done) => (arrived = done));
	await page.route('**/costs/new**', async (route) => {
		if (route.request().method() === 'POST') await held;
		await route.continue();
	});
	await save(page);
	await menu.click();
	await question.getByRole('button', { name: 'Ja, weggaan' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Facturen' })).toBeVisible();
	const answer = page.waitForResponse((response) => response.request().method() === 'POST');
	arrived();
	await (await answer).finished();
	await page.getByRole('link', { name: 'Kosten', exact: true }).first().click();
	await expect(page.getByRole('heading', { level: 1, name: 'Kosten', exact: true })).toBeVisible();
	await expect(row(page, 'Toch niet')).toHaveCount(0);
});

test('a receipt that is entered twice is pointed out, before and after saving', async ({
	page
}) => {
	await signIn(page, '/costs/new');
	const double = page.getByText(/Is dit dezelfde bon\?$/);
	await fill(page, { supplier: 'Shell', amount: '61,21', category: 'Reiskosten' });
	await expect(page.getByText(/Waarvan/)).toBeVisible();
	await expect(double).toHaveCount(0);
	await fill(page, { amount: '61,20' });
	await expect(double).toBeVisible();
	await save(page);
	await expect(page.getByText('De kosten zijn opgeslagen.')).toBeVisible();
	await expect(double).toBeVisible();
	await page.getByRole('link', { name: 'Bekijken' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Shell' })).toBeVisible();
	await page.getByRole('button', { name: 'Kosten verwijderen' }).click();
	await page.getByRole('button', { name: 'Ja, verwijderen' }).click();
	await expect(page.getByText('De kosten zijn verwijderd.')).toBeVisible();
	await expect(double).toHaveCount(0);
});

test('part of a known name is asked about, and Tab goes on to the next field', async ({
	page,
	baseURL
}) => {
	await signIn(page);
	// Enough contacts for a list that scrolls.
	for (const name of ['KPN Zakelijk', 'Adobe', 'Bol', 'Coolblue', 'Gamma', 'Ikea', 'Karwei']) {
		await page.request.post('/contacts/new', { form: { name }, headers: { origin: baseURL! } });
	}
	await page.goto('/costs/new');
	const supplier = page.getByRole('combobox', { name: 'Leverancier' });
	const list = page.getByRole('listbox', { name: 'Leverancier' });
	await supplier.focus();
	await expect(list).toBeVisible();
	expect(await list.evaluate((ul) => ul.scrollHeight > ul.clientHeight)).toBe(true);
	await supplier.press('Tab');
	await expect(page.getByLabel('Datum')).toBeFocused();

	const meant = page.getByRole('button', { name: 'Bedoelt u KPN Zakelijk?' });
	await supplier.fill('kpn');
	await expect(meant).toHaveCount(0);
	// The question does not move a button from under the mouse that leaves the field.
	await supplier.press('Escape');
	await page.getByRole('button', { name: 'Kalender' }).click({ delay: 80 });
	await expect(page.locator('.calendar')).toBeVisible();
	await meant.click();
	await expect(supplier).toHaveValue('KPN Zakelijk');
	await expect(meant).toHaveCount(0);

	// A new name is nothing to ask about.
	await supplier.fill('Zeeman');
	await supplier.press('Tab');
	await expect(page.getByRole('button', { name: /^Bedoelt u/ })).toHaveCount(0);
});

test('an invoice of a supplier below zero is money to receive', async ({ page }) => {
	await signIn(page, '/costs/new');
	await page.getByRole('radio', { name: 'Inkoopfactuur' }).check();
	await fill(page, { supplier: 'Drukwerkplaats', amount: '-50', category: 'Kantoorartikelen' });
	await save(page);
	await expect(row(page, 'Drukwerkplaats')).toContainText('Te ontvangen');
	await row(page, 'Drukwerkplaats').click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Drukwerkplaats');
	await expect(page.locator('.badge')).toHaveText('Te ontvangen');
	await expect(page.getByText(/^Te betalen/)).toHaveCount(0);
	await page.getByLabel('Ontvangen op').fill(day());
	await page.getByRole('button', { name: 'Ontvangen vastleggen' }).click();
	await expect(page.locator('.badge')).toHaveText('Betaald');
});
