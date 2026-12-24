import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ mode: 'serial' });

const password = 'extras-test-password';

const file = (name: string, mimeType: string, content: string | Buffer) => ({
	name,
	mimeType,
	buffer: Buffer.from(content)
});

// A picture of one point, standing in for the photo of a receipt.
const photo = file(
	'bon.png',
	'image/png',
	Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
		'base64'
	)
);

// No width or height, and things in it that must neither run nor be fetched.
const logo = file(
	'logo.svg',
	'image/svg+xml',
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 50" onload="fetch('/ran')">
		<script>fetch('/ran')</script>
		<image href="https://elsewhere.example/x.png" width="10" height="10"/>
		<rect x="20" width="180" height="50" fill="#08a674"/>
	</svg>`
);

async function signIn(page: Page, path = '/') {
	await page.goto('/login');
	await page.getByLabel('Wachtwoord').fill(password);
	await page.getByRole('button', { name: 'Inloggen' }).click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();
	if (path !== '/') await page.goto(path);
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const save = (page: Page) => button(page, 'Opslaan').click();

test('a new installation with a client and an invoice', async ({ page }) => {
	await page.goto('/');
	await page.getByLabel('Naam', { exact: true }).fill('Sam');
	await page.getByLabel('Wachtwoord', { exact: true }).fill(password);
	await page.getByLabel('Wachtwoord herhalen').fill(password);
	await button(page, 'Account aanmaken').click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();

	await page.goto('/settings/company');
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
	await expect(page.getByText('Bedrijfsgegevens opgeslagen.')).toBeVisible();

	await page.goto('/contacts/new');
	await page.getByLabel('Naam', { exact: true }).fill('Bakkerij Jansen');
	await page.getByLabel('Contactpersoon').fill('Fatima');
	await page.getByLabel('Straat en huisnummer').fill('Straat 2');
	await page.getByLabel('Postcode').fill('1234 AB');
	await page.getByLabel('Plaats').fill('Amersfoort');
	await page.getByLabel('Telefoonnummer').fill('033 - 123 45 67');
	await save(page);
	await expect(page.getByRole('link', { name: '033 - 123 45 67' })).toHaveAttribute(
		'href',
		'tel:0331234567'
	);
});

test('an SVG logo is kept as a drawing of it, without running anything', async ({ page }) => {
	const fetched: string[] = [];
	page.on('request', (request) => fetched.push(request.url()));
	await signIn(page, '/settings/company/logo');
	const chooser = page.locator('input[name="logo"]');
	await chooser.setInputFiles(file('kapot.svg', 'image/svg+xml', '<svg><rect'));
	await expect(page.getByText('Dit bestand kan niet worden gelezen.')).toBeVisible();

	await chooser.setInputFiles(logo);
	const preview = page.getByRole('img', { name: 'Uw logo' });
	// Shown on the example invoice before anything is saved.
	await expect(preview).toBeVisible();
	await expect(preview).toHaveAttribute('src', /^blob:/);
	await save(page);
	await expect(page.getByText('Logo opgeslagen.')).toBeVisible();
	await expect(page).toHaveURL(/\/settings\?saved=logo$/);
	await page.goto('/settings/company/logo');
	await expect(preview).toHaveAttribute('src', /^\/logo\//);
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('link', { name: 'Download voorbeeld' }).click()
	]);
	expect(download.suggestedFilename()).toBe('Voorbeeldfactuur.pdf');
	const answer = await page.request.get((await preview.getAttribute('src'))!);
	expect(answer.headers()['content-type']).toBe('image/png');
	// Drawn at the size the invoice needs, in the shape of the drawing.
	const png = await answer.body();
	expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 300]);
	expect(fetched.filter((url) => /\/ran$|elsewhere/.test(url))).toEqual([]);

	await page.goto('/invoices/new');
	await page.getByLabel('Klant').click();
	await page.getByRole('option', { name: 'Bakkerij Jansen' }).click();
	await page.getByLabel('Omschrijving').fill('Werk');
	await page.getByLabel('Prijs').fill('100');
	await save(page);
	await expect(page.locator('img.logo')).toBeVisible();
	await button(page, 'Factuur aanmaken').click();
	const question = page.getByRole('dialog');
	if (await question.isVisible()) await question.getByRole('button').last().click();
	await expect(page.locator('img.logo')).toBeVisible();
});

test('the size of the logo is seen on the example invoice before it is saved', async ({
	page,
	browser
}) => {
	await signIn(page, '/settings/company/logo');
	const sheet = page.getByRole('article', { name: 'Factuur Voorbeeld' });
	await expect(sheet).toContainText('Studio Sam');
	await expect(sheet).toContainText('Voorbeeldklant B.V.');
	const image = sheet.getByRole('img', { name: 'Uw logo' });
	const width = async () => (await image.boundingBox())!.width;
	const slider = page.getByRole('slider', { name: 'Grootte' });
	// Four to one is wide: it reaches the largest width at 138%.
	await expect(slider).toHaveAttribute('max', '138');
	const standard = await width();
	await slider.fill('50');
	await expect.poll(width).toBeCloseTo(standard / 2, 0);
	await page.reload();
	await expect(slider).toHaveValue('100');
	await slider.fill('50');
	await save(page);
	await expect(page.getByText('Logo opgeslagen.')).toBeVisible();
	await page.goto('/settings/company/logo');
	await expect(slider).toHaveValue('50');
	await expect.poll(width).toBeCloseTo(standard / 2, 0);

	// Another file: seen at once, and kept only on saving.
	await page.locator('input[name="logo"]').setInputFiles(photo);
	await expect(image).toHaveAttribute('src', /^blob:/);
	await expect(slider).toHaveAttribute('max', '175');
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('link', { name: 'Download voorbeeld' }).click()
	]);
	expect(download.suggestedFilename()).toBe('Voorbeeldfactuur.pdf');
	await page.reload();
	await expect(image).toHaveAttribute('src', /^\/logo\//);

	// Without scripts: a slider and a button.
	const context = await browser.newContext({
		javaScriptEnabled: false,
		storageState: await page.context().storageState(),
		baseURL: test.info().project.use.baseURL
	});
	const plain = await context.newPage();
	await plain.goto('/settings/company/logo');
	await plain.getByRole('slider', { name: 'Grootte' }).fill('120');
	await save(plain);
	await expect(plain.getByText('Logo opgeslagen.')).toBeVisible();
	await plain.goto('/settings/company/logo');
	await expect(plain.getByRole('slider', { name: 'Grootte' })).toHaveValue('120');
	await context.close();

	await page.setViewportSize({ width: 390, height: 844 });
	await page.reload();
	await expect(slider).toHaveValue('120');
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		)
	).toBeLessThanOrEqual(0);
});

test('paying more than is open on the invoice page is asked first', async ({ page }) => {
	await signIn(page, '/invoices/1');
	await page.getByRole('textbox', { name: 'Bedrag' }).fill('200');
	await button(page, 'Betaling opslaan').click();
	const question = page.getByRole('dialog');
	await expect(question).toContainText('€ 79,00');
	await question.getByRole('button', { name: 'Annuleren' }).click();
	await page.reload();
	await expect(page.locator('.badge')).toHaveText('Open');
});

test('a photo is kept as a draft, completed, and given a receipt later', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await signIn(page, '/costs/new');
	await page.locator('input[name="receipt"]').setInputFiles(photo);
	await button(page, 'Als concept bewaren').click();
	await expect(page.getByText('Het concept is bewaard.')).toBeVisible();

	await page.goto('/');
	await page.getByRole('link', { name: /1 concept bij de kosten/ }).click();
	await page.getByRole('link', { name: /Nog geen leverancier/ }).click();
	await page.waitForURL(/\/costs\/drafts\/1/);
	await page.getByLabel('Leverancier').fill('Bruna');
	await page.getByLabel('Bedrag inclusief btw').fill('12,10');
	await page.getByLabel('Categorie').selectOption({ label: 'Kantoorartikelen' });
	await save(page);
	await expect(page.getByText('De kosten zijn opgeslagen.')).toBeVisible();
	await page.getByRole('link', { name: /Bruna/ }).click();
	await expect(page.getByRole('link', { name: /bon\.png/ })).toHaveCount(0);
	await expect(page.getByRole('img', { name: 'Bon van Bruna' })).toBeVisible();

	// A draft that is not wanted after all is thrown away.
	await page.goto('/costs/new');
	await page.getByLabel('Leverancier', { exact: true }).fill('Vergissing');
	await button(page, 'Als concept bewaren').click();
	await page.getByRole('link', { name: /Vergissing/ }).click();
	await button(page, 'Concept verwijderen').click();
	await expect(page.getByRole('link', { name: /Vergissing/ })).toHaveCount(0);
});

test('an invoice of a supplier is owed until it is marked as paid', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await signIn(page, '/costs/new');
	await page.getByRole('radio', { name: /Inkoopfactuur/ }).check();
	await page.getByLabel('Leverancier', { exact: true }).fill('Drukkerij');
	await page.getByLabel('Bedrag inclusief btw').fill('121');
	await expect(page.getByText('Controleer of op de factuur staan')).toBeVisible();
	await page.getByLabel('Categorie').selectOption({ label: 'Reclame' });
	await save(page);
	await page.goto('/');
	await expect(page.getByRole('link', { name: /Te betalen.*121,00/ })).toBeVisible();
	await page.goto('/costs?show=open');
	await page.getByRole('link', { name: /Drukkerij/ }).click();

	// A receipt is added from the page itself, also by dropping it there.
	const dropped = await page.evaluateHandle(
		(bytes) => {
			const data = new DataTransfer();
			data.items.add(new File([new Uint8Array(bytes)], 'factuur.png', { type: 'image/png' }));
			return data;
		},
		[...photo.buffer]
	);
	await page.getByRole('button', { name: /^Bon toevoegen/ }).dispatchEvent('drop', {
		dataTransfer: dropped
	});
	await expect(page.getByRole('img', { name: 'Bon van Drukkerij' })).toBeVisible();

	await button(page, 'Betaald vastleggen').click();
	await expect(button(page, 'Toch niet betaald')).toBeVisible();
	await page.goto('/costs?show=open');
	await expect(page.getByRole('link', { name: /Drukkerij/ })).toHaveCount(0);
});

test('on a wide screen the empty place of the receipt picks a file', async ({ page }) => {
	await signIn(page, '/costs/new');
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: /^Bon toevoegen/ }).press('Enter');
	await (await chooser).setFiles(photo);
	await expect(page.getByRole('img', { name: 'Bon', exact: true })).toBeVisible();
});

test('clients are searched, and dark stays on this device, also signed out', async ({ page }) => {
	await signIn(page, '/contacts');
	await expect(page.getByRole('link', { name: /Bakkerij Jansen/ })).toContainText('121,00');
	await page.getByRole('searchbox').fill('amersf fatima');
	await expect(page.getByRole('link', { name: /Bakkerij Jansen/ })).toBeVisible();
	await page.getByRole('searchbox').fill('utrecht');
	await expect(page.getByText('Geen contacten gevonden.')).toBeVisible();
	await page.goto('/contacts?q=bakkerij');
	await expect(page.getByRole('searchbox')).toHaveValue('bakkerij');

	await page.goto('/settings/appearance');
	await page.getByRole('radio', { name: /^Donker/ }).check();
	await save(page);
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await page.context().clearCookies({ name: 'stuiver_session' });
	await page.goto('/login');
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await expect(page.locator('meta[name="theme-color"]').first()).toHaveAttribute(
		'content',
		'#12181a'
	);
});

// Screens have become narrower than the page more than once without anyone meaning it.
test('every screen is as wide as the page', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await signIn(page);
	const routes = [
		...['/', '/invoices', '/invoices/new', '/costs', '/costs/new', '/bank', '/bank/opening'],
		...['/bank/accounts/new', '/vat', '/contacts', '/contacts/new', '/contacts/1', '/settings'],
		...['company', 'company/logo', 'vat', 'payment', 'invoice-number', 'data', 'appearance'].map(
			(name) => `/settings/${name}`
		),
		'/settings/account',
		'/settings/password'
	];
	await page.goto('/invoices?period=all');
	routes.push((await page.locator('main a[href^="/invoices/"]').last().getAttribute('href'))!);
	for (const route of routes) {
		await page.goto(route);
		// The room left beside the card, table or sheet that reaches furthest.
		const room = () =>
			page.locator('main').evaluate((main) => {
				const edge =
					main.getBoundingClientRect().right - parseFloat(getComputedStyle(main).paddingRight);
				const boxes = [...main.querySelectorAll('*')]
					.filter((element) => parseFloat(getComputedStyle(element).borderTopWidth) > 0)
					.map((element) => element.getBoundingClientRect())
					.filter((box) => box.width > 200);
				return boxes.length ? Math.round(edge - Math.max(...boxes.map((box) => box.right))) : 0;
			});
		await expect.poll(room, { message: route }).toBeLessThanOrEqual(2);
	}
});
