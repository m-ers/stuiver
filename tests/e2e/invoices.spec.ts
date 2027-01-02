import { devices, expect, test, type Locator, type Page } from '@playwright/test';

// One installation in which a small business sends its first invoices. The tests
// depend on each other's result, so they run in order and stop at the first failure.
test.describe.configure({ mode: 'serial' });

const password = 'correct paard batterij';
const client = 'Bakkerij De Korenbloem B.V.';

// Invoices are dated today, as the form does by itself, so their numbers are of this year.
const now = new Date();
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(now);
const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
const todayInWords = new Intl.DateTimeFormat('nl-NL', {
	dateStyle: 'long',
	timeZone: 'Europe/Amsterdam'
}).format(now);
// As the list of payments writes it: "23 dec 2026".
const todayShort = new Intl.DateTimeFormat('nl-NL', {
	day: 'numeric',
	month: 'short',
	year: 'numeric',
	timeZone: 'Europe/Amsterdam'
}).format(now);
const year = Number(today.slice(0, 4));
/** The invoice number of this year with that number after the year: "2026-0037". */
const number = (sequence: number) => `${year}-${String(sequence).padStart(4, '0')}`;
const row = (page: Page, sequence: number) =>
	page.getByRole('link', { name: new RegExp(number(sequence)) });
/** The row of a draft in a list: it starts with "Concept"; the "Concepten" filter is not meant. */
const draftRow = (page: Page) => page.getByRole('link', { name: /^Concept(?!en)/ });
/** Opens an invoice from a list and waits until its own screen is there. */
async function open(page: Page, link: Locator) {
	await link.click();
	await page.waitForURL(/\/invoices\/\d+$/);
}

async function signIn(page: Page, path = '/') {
	await page.goto('/login');
	await page.getByLabel('Wachtwoord').fill(password);
	await page.getByRole('button', { name: 'Inloggen' }).click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();
	if (path !== '/') await page.goto(path);
}

const pathOf = (page: Page) => new URL(page.url()).pathname;
const line = (page: Page, n: number) => page.getByRole('listitem', { name: `Regel ${n}` });
const price = (item: Locator) => item.getByLabel('Prijs');
const vat = (item: Locator) => item.getByLabel('Btw', { exact: true });
const save = (page: Page) => page.getByRole('button', { name: 'Opslaan', exact: true }).click();
const issue = (page: Page) => page.getByRole('button', { name: 'Factuur aanmaken' }).click();
const paper = (page: Page) => page.getByRole('article');

/** Fills a line of the invoice form; what is left out keeps its value. */
async function fillLine(
	page: Page,
	n: number,
	values: { description?: string; quantity?: string; price?: string; vat?: string }
) {
	const item = line(page, n);
	if (values.description !== undefined) {
		await item.getByLabel('Omschrijving').fill(values.description);
	}
	if (values.quantity !== undefined) await item.getByLabel('Aantal').fill(values.quantity);
	if (values.price !== undefined) await price(item).fill(values.price);
	if (values.vat !== undefined) await vat(item).selectOption({ label: values.vat });
}

/** Starts a new invoice for the client, dated today. */
async function newInvoice(page: Page) {
	await page.goto('/invoices/new');
	// Typing a part of the name shows the clients that fit, right under the field.
	await page.getByLabel('Klant').fill('korenbl');
	await page.getByRole('option', { name: client }).click();
	await expect(page.getByLabel('Klant')).toHaveValue(client);
	// The date is shown the Dutch way: day, month, year.
	await expect(page.getByLabel('Factuurdatum')).toHaveValue(today.split('-').reverse().join('-'));
}

/**
 * Goes to the form of the invoice on the screen. For an invoice that has its number a
 * pop-up first says what changing means.
 */
async function change(page: Page) {
	await page.getByRole('link', { name: 'Wijzigen', exact: true }).click();
	const sure = page.getByRole('link', { name: 'Ja, wijzigen' });
	await expect(sure.or(page.getByRole('button', { name: 'Opslaan', exact: true }))).toBeVisible();
	if (await sure.isVisible()) await sure.click();
	await page.waitForURL(/\/edit$/);
}

/** A day as it is typed, "23-12-2026", `days` from today in the Netherlands. */
const day = (days = 0) =>
	new Intl.DateTimeFormat('nl-NL', {
		timeZone: 'Europe/Amsterdam',
		day: '2-digit',
		month: '2-digit',
		year: 'numeric'
	}).format(Date.now() + days * 86_400_000);

test('a new installation: account and business details', async ({ page }) => {
	await page.goto('/');
	await page.getByLabel('Naam', { exact: true }).fill('Sam');
	await page.getByLabel('Wachtwoord', { exact: true }).fill(password);
	await page.getByLabel('Wachtwoord herhalen').fill(password);
	await page.getByRole('button', { name: 'Account aanmaken' }).click();
	await expect(page.getByText('Nog geen facturen of kosten.')).toBeVisible();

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
});

test('nothing about clients or invoices can be seen without signing in', async ({ page }) => {
	for (const path of [
		'/invoices',
		'/invoices/new',
		'/invoices/1',
		'/invoices/1/edit',
		'/invoices/1/pdf',
		'/contacts',
		'/settings/invoice-number'
	]) {
		await page.goto(path);
		expect(pathOf(page), path).toBe('/login');
	}
});

test('the first invoice starts with making a client', async ({ page }) => {
	await signIn(page, '/invoices');
	await expect(page.getByText('Nog geen facturen.')).toBeVisible();
	await page.getByRole('link', { name: 'Nieuwe factuur' }).click();
	await expect(page.getByText('Maak eerst een contact aan.')).toBeVisible();
	await page.getByRole('link', { name: 'Nieuw contact' }).click();

	// A client needs a name; the rest is checked and tidied.
	await page.getByLabel('Postcode').fill('3811cd');
	await page.getByLabel('KvK-nummer').fill('12');
	await save(page);
	await expect(page.getByText('Vul een naam in.')).toBeVisible();
	await expect(page.getByLabel('KvK-nummer')).toHaveAttribute('aria-invalid', 'true');
	await page.getByLabel('Naam', { exact: true }).fill(client);
	await page.getByLabel('Contactpersoon').fill('Fatima El Amrani');
	await page.getByLabel('KvK-nummer').fill('');
	await save(page);

	// Straight on to the invoice this was for, with the new client chosen.
	await expect(page.getByRole('heading', { name: 'Nieuwe factuur' })).toBeVisible();
	await expect(page.getByLabel('Klant')).toHaveValue(client);
});

test('the form adds up while typing and says what is wrong on the right line', async ({ page }) => {
	await signIn(page);
	await newInvoice(page);
	await fillLine(page, 1, { description: 'Ontwerp huisstijl', price: '1250' });
	await page.getByRole('button', { name: 'Regel toevoegen' }).click();
	await expect(line(page, 2).getByLabel('Omschrijving')).toBeFocused();
	await fillLine(page, 2, {
		description: 'Uren website',
		quantity: '7,5',
		price: '85,00'
	});
	await page.getByRole('button', { name: 'Regel toevoegen' }).click();
	await fillLine(page, 3, {
		description: 'Vakboek typografie',
		quantity: '2',
		price: '19,99',
		vat: '9%'
	});

	// A line is put in another place by its grip: with the arrow keys, or by dragging.
	await page.getByRole('button', { name: 'Regel 3 verplaatsen' }).press('ArrowUp');
	await expect(line(page, 2).getByLabel('Omschrijving')).toHaveValue('Vakboek typografie');
	await expect(page.getByRole('button', { name: 'Regel 2 verplaatsen' })).toBeFocused();
	const target = (await line(page, 3).boundingBox())!;
	await page.getByRole('button', { name: 'Regel 2 verplaatsen' }).hover();
	await page.mouse.down();
	await page.mouse.move(target.x + 20, target.y + target.height - 4, { steps: 5 });
	await page.mouse.up();
	await expect(line(page, 3).getByLabel('Omschrijving')).toHaveValue('Vakboek typografie');
	await expect(line(page, 2).getByLabel('Omschrijving')).toHaveValue('Uren website');

	// 21% of € 1.887,50 is € 396,38 and 9% of € 39,98 is € 3,60.
	const totals = page.locator('dl.totals');
	await expect(line(page, 2)).toContainText('€ 637,50');
	await expect(totals).toContainText('Subtotaal € 1.927,48');
	await expect(totals).toContainText('21% btw over € 1.887,50 € 396,38');
	await expect(totals).toContainText('9% btw over € 39,98 € 3,60');
	await expect(totals).toContainText('Totaal € 2.327,46');

	// A mistake on the second line is reported there, and nothing that was typed is lost.
	await fillLine(page, 2, { price: 'veel' });
	await save(page);
	await expect(page.getByText('Controleer de gemarkeerde velden.')).toBeVisible();
	await expect(line(page, 2).getByText('Vul een bedrag in, bijvoorbeeld 85,00.')).toBeVisible();
	await expect(line(page, 1).getByRole('paragraph').filter({ hasText: 'Vul' })).toHaveCount(0);
	await expect(price(line(page, 2))).toHaveValue('veel');
	await expect(line(page, 3).getByLabel('Omschrijving')).toHaveValue('Vakboek typografie');
	await expect(vat(line(page, 3)).locator('option:checked')).toHaveText('9%');

	// A line can be taken away again: the third one moves up.
	await page.getByRole('button', { name: 'Regel 2 verwijderen' }).click();
	await expect(line(page, 2).getByLabel('Omschrijving')).toHaveValue('Vakboek typografie');
	await page.getByRole('button', { name: 'Regel toevoegen' }).click();
	await fillLine(page, 3, { description: 'Uren website', quantity: '7,5', price: '85' });
	await save(page);

	await expect(page.getByRole('heading', { level: 1, name: 'Conceptfactuur' })).toBeVisible();
	await expect(paper(page)).toContainText('Concept');
	await expect(paper(page)).toContainText('€ 2.327,46');
});

test('the lines are typed in as in a table', async ({ page }) => {
	await signIn(page);
	await newInvoice(page);
	// The day to pay by follows from the invoice date and the payment term.
	const due = new Date(Date.parse(today) + 14 * 86_400_000).toISOString().slice(0, 10);
	await expect(page.getByRole('main')).toContainText(due.split('-').reverse().join('-'));

	// What is typed after a click replaces the 1 that stood there.
	await line(page, 1).getByLabel('Aantal').click();
	await page.keyboard.type('8');
	await expect(line(page, 1).getByLabel('Aantal')).toHaveValue('8');
	// A second click puts the cursor in the number, to change a part of it.
	await line(page, 1).getByLabel('Aantal').click();
	await page.keyboard.press('ArrowRight');
	await page.keyboard.type(',5');
	await expect(line(page, 1).getByLabel('Aantal')).toHaveValue('8,5');

	// Enter makes the next line, or goes to it when it is there.
	await price(line(page, 1)).fill('75');
	await page.keyboard.press('Enter');
	await expect(line(page, 2).getByLabel('Omschrijving')).toBeFocused();
	await line(page, 1).getByLabel('Aantal').press('Enter');
	await expect(line(page, 2).getByLabel('Omschrijving')).toBeFocused();
	await expect(page.getByRole('listitem', { name: /^Regel/ })).toHaveCount(2);
});

test('a draft cannot be issued while details of the client are missing', async ({ page }) => {
	await signIn(page, '/invoices');
	await open(page, draftRow(page));
	await expect(page.getByText('Deze factuur kan nog niet worden aangemaakt.')).toBeVisible();
	await expect(
		page.getByText('De gegevens van de klant zijn niet compleet. Ontbreekt: adres en plaats.')
	).toBeVisible();
	await expect(page.getByRole('button', { name: 'Factuur aanmaken' })).toHaveCount(0);

	await page.getByRole('link', { name: 'Contact wijzigen' }).click();
	await page.getByLabel('Straat en huisnummer').fill('Molenweg 4');
	await page.getByLabel('Plaats').fill('Amersfoort');
	await save(page);
	// Saving leads back to the draft, which follows the client: it shows the address.
	await expect(page.getByRole('heading', { level: 1, name: 'Conceptfactuur' })).toBeVisible();
	await expect(paper(page)).toContainText('Molenweg 4');
	await expect(page.getByRole('button', { name: 'Factuur aanmaken' })).toBeVisible();
});

test('after saving on a phone the mistake or the message is on the screen', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await signIn(page, '/settings/company?back=//example.com');
	const name = page.getByLabel('Bedrijfsnaam');
	await name.fill('');
	await save(page);
	await expect(name).toBeFocused();
	await expect(name).toBeInViewport();

	// An address outside Stuiver is not followed: the screen stays and says it was saved.
	await name.fill('Jansen Ontwerp');
	await save(page);
	await expect(page.getByText('Bedrijfsgegevens opgeslagen.')).toBeInViewport();
	expect(pathOf(page)).toBe('/settings/company');

	await page.goto('/invoices/new');
	await save(page);
	await expect(page.getByRole('combobox', { name: 'Klant' })).toBeFocused();
	await expect(page.getByRole('combobox', { name: 'Klant' })).toBeInViewport();

	await page.goto('/costs/new');
	await save(page);
	await expect(page.getByLabel('Leverancier')).toBeFocused();
	await expect(page.getByLabel('Leverancier')).toBeInViewport();
});

test('the number an invoice gets can be set before the first one of the year', async ({ page }) => {
	await signIn(page, '/invoices');
	await open(page, draftRow(page));
	const invoicePath = pathOf(page);
	// A number cannot be taken back, so before the first invoice of the year the screen
	// says where the numbers start.
	await expect(
		page.getByText(`Het eerste factuurnummer van ${year} wordt ${number(1)}.`)
	).toBeVisible();
	// It is dated today, so nothing is said about the date.
	await expect(page.getByRole('button', { name: 'Op vandaag zetten' })).toHaveCount(0);

	await page.getByRole('link', { name: 'Ander nummer instellen' }).click();
	await expect(
		page.getByRole('heading', { level: 1, name: 'Volgend factuurnummer' })
	).toBeVisible();
	await expect(page.getByText(`Nog geen facturen in ${year}.`)).toBeVisible();
	const next = page.getByLabel('Volgend factuurnummer');
	await expect(next).toHaveValue('0001');
	await next.fill('0');
	await save(page);
	await expect(page.getByText('Vul een nummer in van 1 tot en met 999999.')).toBeVisible();
	await next.fill('36');
	await save(page);
	// Saving leads back to the draft it was for.
	await expect(
		page.getByText(`Het eerste factuurnummer van ${year} wordt ${number(36)}.`)
	).toBeVisible();
	expect(pathOf(page)).toBe(invoicePath);

	// Opened from the settings, the screen stays and says what was saved.
	await page.goto('/settings/invoice-number');
	await next.fill('37');
	await save(page);
	await expect(
		page.getByText(`Opgeslagen. De volgende factuur krijgt nummer ${number(37)}.`)
	).toBeVisible();
	await expect(next).toHaveValue('0037');

	// Issuing gives the invoice its number.
	await page.goto(invoicePath);
	await expect(
		page.getByText(`Het eerste factuurnummer van ${year} wordt ${number(37)}.`)
	).toBeVisible();
	await issue(page);
	await expect(page.getByText(`Factuur ${number(37)} is aangemaakt.`)).toBeVisible();
	// Sending it comes first, so the form for a payment is there but closed.
	await expect(page.getByRole('button', { name: 'Betaling opslaan' })).toBeHidden();
	await page.getByText('Betaling toevoegen', { exact: true }).click();
	await expect(page.getByRole('textbox', { name: 'Bedrag' })).toHaveValue('2327,46');
	await expect(
		page.getByRole('heading', { level: 1, name: `Factuur ${number(37)}` })
	).toBeVisible();
	await expect(paper(page)).toContainText(`onder vermelding van factuurnummer ${number(37)}`);

	// The PDF has a name that says what it is, and is the same file every time.
	const firstTime = await page.request.get(`${invoicePath}/pdf`);
	expect(firstTime.headers()['content-type']).toBe('application/pdf');
	expect(firstTime.headers()['content-disposition']).toContain(
		`filename="Factuur ${number(37)}.pdf"`
	);
	const file = await firstTime.body();
	expect(file.subarray(0, 5).toString()).toBe('%PDF-');
	const secondTime = await (await page.request.get(`${invoicePath}/pdf`)).body();
	expect(secondTime.equals(file)).toBe(true);
});

test('an invoice can still be changed after it was issued, with a warning', async ({ page }) => {
	await signIn(page, '/invoices');
	await open(page, row(page, 37));
	const invoicePath = pathOf(page);
	const before = await (await page.request.get(`${invoicePath}/pdf`)).body();

	// The warning comes as a pop-up, before the form: it can still be called off.
	await page.getByRole('link', { name: 'Wijzigen', exact: true }).click();
	const warning = page.getByRole('dialog', { name: `Factuur ${number(37)} wijzigen` });
	await expect(warning.getByText(/^Deze factuur is al aangemaakt\./)).toBeVisible();
	// Going back is the answer that is ready: Enter does not change anything.
	await expect(warning).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(warning).toHaveCount(0);
	expect(pathOf(page)).toBe(invoicePath);

	await change(page);
	await expect(
		page.getByRole('heading', { level: 1, name: `Factuur ${number(37)} wijzigen` })
	).toBeVisible();
	// The delivery date the invoice states is shown, so another invoice date does not move it.
	await expect(page.getByLabel('Leverdatum')).toHaveValue(today.split('-').reverse().join('-'));

	// The number is of this year, so the date stays in this year.
	await page.getByLabel('Factuurdatum').fill(`${year + 1}-01-02`);
	await save(page);
	await expect(page.getByLabel('Factuurdatum')).toHaveAttribute('aria-invalid', 'true');
	await expect(
		page.getByText(new RegExp(`Kies een datum in ${year}\\.|Werk Stuiver bij`))
	).toBeVisible();

	await page.getByLabel('Factuurdatum').fill(today);
	await page.getByLabel('Referentie').fill('PO-4471');
	await save(page);
	await expect(page.getByText('De wijzigingen zijn opgeslagen.')).toBeVisible();
	// The same invoice with the same number, and a new PDF that is kept again.
	await expect(
		page.getByRole('heading', { level: 1, name: `Factuur ${number(37)}` })
	).toBeVisible();
	await expect(paper(page)).toContainText('PO-4471');
	await expect(paper(page)).toContainText('€ 2.327,46');
	const after = await (await page.request.get(`${invoicePath}/pdf`)).body();
	expect(after.equals(before)).toBe(false);
	const again = await (await page.request.get(`${invoicePath}/pdf`)).body();
	expect(again.equals(after)).toBe(true);

	// The invoice as it was before the change is kept: it may have been sent like that.
	await page.getByText('Eerdere versies').click();
	const earlier = await page.getByRole('link', { name: /^Pdf van / }).getAttribute('href');
	const kept = await page.request.get(earlier!);
	expect(kept.headers()['content-disposition']).toContain(
		`filename="Factuur ${number(37)} (eerdere versie).pdf"`
	);
	expect((await kept.body()).equals(before)).toBe(true);
	expect((await page.request.get(`${invoicePath}/pdf?revision=99`)).status()).toBe(404);
});

test('after that the numbers simply count on', async ({ page }) => {
	await signIn(page);
	await newInvoice(page);
	await fillLine(page, 1, { description: 'Onderhoud website', price: '95' });
	await save(page);
	// After the first invoice of the year nothing is said about numbers any more.
	await expect(page.getByRole('button', { name: 'Factuur aanmaken' })).toBeVisible();
	await expect(page.getByText(/eerste factuurnummer/)).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Ander nummer instellen' })).toHaveCount(0);
	await issue(page);
	// € 95,00 plus 21% is € 114,95.
	await expect(page.getByText(`Factuur ${number(38)} is aangemaakt.`)).toBeVisible();
	await expect(page.getByText('Nog te betalen: € 114,95')).toBeVisible();

	// A number that was used cannot be given out again.
	await page.goto('/settings');
	await page.getByRole('link', { name: `Volgend factuurnummer ${number(39)}` }).click();
	await expect(page.getByText(`Laatst gebruikt: ${number(38)}.`)).toBeVisible();
	await page.getByLabel('Volgend factuurnummer').fill('38');
	await save(page);
	await expect(
		page.getByText(`Kies een nummer na ${number(38)}, het laatste nummer dat is gebruikt.`)
	).toBeVisible();

	// A draft can be thrown away without leaving a gap in the numbers.
	await newInvoice(page);
	await fillLine(page, 1, { description: 'Vergissing', price: '1' });
	await save(page);
	await page.getByRole('button', { name: 'Concept verwijderen' }).click();
	await page.getByRole('button', { name: 'Ja, verwijderen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Facturen' })).toBeVisible();
	await expect(page.getByText('Vergissing')).toHaveCount(0);
	// An issued invoice is no draft any more: removing it has a warning of its own.
	await open(page, row(page, 38));
	await expect(page.getByRole('button', { name: 'Concept verwijderen' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Factuur verwijderen' })).toBeVisible();
});

test('the list of invoices can be searched and sorted', async ({ page }) => {
	await signIn(page, '/invoices');
	const rows = page.locator('.list li a');
	// The usual order: the newest invoice first.
	await expect(rows.first()).toContainText(number(38));

	// A click on the head of a column sorts by it; a second click turns the order around.
	await page.getByRole('link', { name: 'Nummer', exact: true }).click();
	await expect(rows.first()).toContainText(number(37));
	await expect(page).toHaveURL(/sort=number/);
	await page.getByRole('link', { name: /^Nummer/ }).click();
	await expect(rows.first()).toContainText(number(38));
	await page.getByRole('link', { name: /^Bedrag/ }).click();
	await expect(rows.first()).toContainText(number(37));

	// Searching narrows the list down while typing: by amount, number or client.
	const search = page.getByRole('searchbox', { name: 'Zoek op nummer, klant of bedrag' });
	await search.fill('114,95');
	await expect(rows).toHaveCount(1);
	await expect(rows.first()).toContainText(number(38));
	await expect(search).toBeFocused();
	await search.fill('korenbl');
	await expect(rows).toHaveCount(2);
	await search.fill('bestaat niet');
	await expect(page.getByText('Geen facturen gevonden.')).toBeVisible();

	// The tabs keep what was searched for, and the address holds it all.
	await search.fill(number(37));
	await page.getByRole('link', { name: 'Open', exact: true }).click();
	await expect(rows).toHaveCount(1);
	await expect(page).toHaveURL(/show=open/);
	await expect(page).toHaveURL(/sort=amount/);
	await page.reload();
	await expect(rows).toHaveCount(1);
	await expect(search).toHaveValue(number(37));
});

test('the list of invoices can be narrowed down to a period, with its totals', async ({ page }) => {
	await signIn(page, '/invoices?sort=amount');
	const rows = page.locator('.list li a');
	const totals = page.locator('.totals');
	const quarter = Math.ceil(Number(today.slice(5, 7)) / 3);
	const name = `${quarter}e kwartaal ${year}`;
	const picker = page.locator('summary', { hasText: 'Periode' });
	const all = await rows.count();
	await expect(totals).toContainText(`${all} facturen`);

	await picker.click();
	await page.getByRole('link', { name, exact: true }).click();
	await expect(page).toHaveURL(new RegExp(`period=${year}-${quarter}&sort=amount`));
	await expect(picker).toContainText(name);
	// The panel closes after a choice, and the period stays after a reload.
	await expect(page.getByRole('link', { name, exact: true })).toBeHidden();
	await page.reload();
	await expect(picker).toContainText(name);

	// The totals are of what is shown: here one invoice of € 100 at 21% and 9% or so.
	await page.getByRole('searchbox').fill(number(38));
	await expect(rows).toHaveCount(1);
	await expect(totals).toContainText('1 factuur');
	await expect(totals).toContainText(/Met btw\s*€\s114,95/);
	await expect(totals).toContainText(/Zonder btw\s*€\s95,00/);

	// A year without invoices is empty; going back brings the list of before.
	await picker.click();
	await expect(page.getByRole('button', { name: 'Volgend jaar' })).toBeDisabled();
	await page.getByRole('link', { name: 'Alle perioden' }).click();
	await expect(page).not.toHaveURL(/period=/);
	await page.goBack();
	await expect(picker).toContainText(name);
	await expect(page).toHaveURL(new RegExp(`period=${year}-${quarter}`));

	// Escape and a click elsewhere put the panel away.
	await picker.click();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('link', { name: 'Alle perioden' })).toBeHidden();
	await picker.click();
	await page.getByRole('heading', { level: 1 }).click();
	await expect(page.getByRole('link', { name: 'Alle perioden' })).toBeHidden();
	// So does going on with the keyboard from the last choice.
	await picker.click();
	await page.getByRole('link', { name: 'Alle perioden' }).focus();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('link', { name: 'Alle perioden' })).toBeHidden();
});

test('an invoice is paid, and a payment can be removed', async ({ page }) => {
	await signIn(page, '/invoices');
	// € 2.327,46 and € 114,95 are waiting to be paid.
	await expect(page.getByRole('paragraph').getByText('€ 2.442,41')).toBeVisible();
	await open(page, row(page, 38));

	await page.getByLabel('Betaald op').fill('2999-01-01');
	await page.getByRole('button', { name: 'Betaling opslaan' }).click();
	await expect(page.getByText('Deze datum ligt in de toekomst.')).toBeVisible();
	await page.getByLabel('Betaald op').fill(`${year - 2}-01-01`);
	await page.getByRole('button', { name: 'Betaling opslaan' }).click();
	await expect(
		page.getByText('Deze datum ligt meer dan een jaar voor de factuurdatum.')
	).toBeVisible();

	// Tomorrow typed without a year is refused too, and not booked as a day of last year. Only
	// on 31 December it is a day that has been: 1 January of this year.
	const [, month, day] = tomorrow.split('-');
	if (tomorrow.startsWith(String(year))) {
		await page.getByLabel('Betaald op').fill(`${day}-${month}`);
		await page.getByLabel('Betaald op').press('Enter');
		await expect(page.getByText('Deze datum ligt in de toekomst.')).toBeVisible();
		await page.getByLabel('Betaald op').blur();
		await expect(page.getByLabel('Betaald op')).toHaveValue(`${day}-${month}-${year}`);
	}

	// A day can also be picked from the calendar; days that are still to come cannot.
	await page.getByLabel('Betaald op').fill('');
	await page.getByRole('button', { name: 'Kalender' }).click();
	await page.getByRole('button', { name: 'Volgende maand' }).click();
	await expect(page.getByRole('group').getByRole('button', { name: /^1 / })).toBeDisabled();
	await page.getByRole('button', { name: 'Vorige maand' }).click();
	await page.getByRole('button', { name: todayInWords, exact: true }).click();
	await expect(page.getByLabel('Betaald op')).toHaveValue(today.split('-').reverse().join('-'));
	await page.getByRole('button', { name: 'Betaling opslaan' }).click();
	await expect(page.getByText(`Ontvangen op ${todayShort}`)).toBeVisible();
	await expect(page.locator('.badge')).toHaveText('Betaald');

	await page.goto('/invoices?show=paid');
	await expect(row(page, 38)).toBeVisible();
	await expect(row(page, 37)).toHaveCount(0);
	await expect(page.getByText('€ 2.327,46').first()).toBeVisible();

	await open(page, row(page, 38));
	// Removing a payment is asked first.
	await page.getByRole('button', { name: /^Betaling van € 114,95 .* verwijderen$/ }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Ja, verwijderen' }).click();
	await expect(page.getByText('Nog te betalen: € 114,95')).toBeVisible();
});

test('the lists say what is still open of an invoice that was paid in part', async ({ page }) => {
	await signIn(page, '/invoices');
	await open(page, row(page, 38));
	const amount = page.getByRole('textbox', { name: 'Bedrag' });
	// An invoice that is opened later has the form ready.
	await expect(amount).toHaveValue('114,95');
	await amount.fill('50');
	await page.getByRole('button', { name: 'Betaling opslaan' }).click();
	await expect(page.getByText('Nog te betalen: € 64,95')).toBeVisible();

	// The list adds up what was invoiced, and says what of it is still to come.
	await page.goto('/invoices?show=open');
	await expect(row(page, 38)).toContainText('€ 114,95 nog € 64,95');
	await expect(row(page, 37)).not.toContainText('nog');
	// On the start page the rows add up to what is open: € 2.327,46 and € 64,95.
	await page.goto('/');
	await expect(page.getByText('€ 2.392,41').first()).toBeVisible();
	await expect(row(page, 38)).toContainText('€ 64,95 van € 114,95');

	await page.goto('/invoices');
	await open(page, row(page, 38));
	await page.getByRole('button', { name: /^Betaling van € 50,00 .* verwijderen$/ }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Ja, verwijderen' }).click();
	await expect(page.getByText('Nog te betalen: € 114,95')).toBeVisible();
});

test('a credit note takes an invoice back and gets the next number', async ({ page }) => {
	await signIn(page, '/invoices');
	await open(page, row(page, 38));
	const invoicePath = pathOf(page);

	// The question before removing advises a credit note, and offers to make it.
	await page.getByRole('button', { name: 'Factuur verwijderen' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Creditfactuur maken' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Conceptcreditfactuur' })).toBeVisible();
	// The draft says what it does and what is still to do.
	await expect(
		page.getByText(`Neemt de hele factuur terug.`, {
			exact: false
		})
	).toBeVisible();
	await page.getByRole('button', { name: 'Concept verwijderen' }).click();
	await page.getByRole('button', { name: 'Ja, verwijderen' }).click();
	await expect(page.getByText('De creditfactuur is verwijderd.')).toBeVisible();

	// The same from the buttons above the invoice.
	await page.getByRole('button', { name: 'Creditfactuur maken' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Conceptcreditfactuur' })).toBeVisible();
	await expect(paper(page)).toContainText('€ -114,95');

	// Asking again leads to the same draft: an invoice has one credit note.
	await page.goto(invoicePath);
	await expect(page.getByText('Er staat een creditfactuur in concept klaar.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Creditfactuur maken' })).toHaveCount(0);
	await page.getByRole('link', { name: 'Concept bekijken' }).click();

	// It takes back the whole invoice by itself, and stays with the client of the invoice.
	await change(page);
	await expect(
		page.getByRole('heading', { level: 1, name: 'Creditfactuur wijzigen' })
	).toBeVisible();
	await expect(page.getByLabel('Klant')).toHaveCount(0);
	await expect(line(page, 1).getByLabel('Aantal')).toHaveValue('-1');
	await save(page);
	await page.getByRole('button', { name: 'Creditfactuur aanmaken' }).click();
	await expect(page.getByText(`Creditfactuur ${number(39)} is aangemaakt.`)).toBeVisible();
	await expect(paper(page)).toContainText(
		`Creditfactuur bij factuur ${number(38)} van ${todayInWords}.`
	);

	await page.goto(invoicePath);
	await expect(page.locator('.badge')).toHaveText('Gecrediteerd');
	await expect(page.getByText(`Gecrediteerd met creditfactuur ${number(39)}.`)).toBeVisible();
	// The credit note counts on what the invoice says, so the invoice stays as it is.
	await expect(page.getByRole('link', { name: 'Wijzigen' })).toHaveCount(0);
	await page.goto(`${invoicePath}/edit`);
	expect(pathOf(page)).toBe(invoicePath);
	// Only the first invoice is still waiting to be paid.
	await page.goto('/');
	await expect(page.getByText('€ 2.327,46').first()).toBeVisible();
	await expect(page.getByRole('paragraph').getByText('€ 2.442,41')).toHaveCount(0);
});

test('a payment on a credited invoice can be removed and entered again, and paid back', async ({
	page
}) => {
	await signIn(page, '/invoices');
	await open(page, row(page, 38));
	const invoicePath = pathOf(page);
	// By role, so that the closed form for another payment is not meant.
	const amount = page.getByRole('textbox', { name: 'Bedrag' });
	const owed = page.getByText('Nog terug te betalen: € 114,95', { exact: true });

	// Nothing is asked any more, but the money the client sent can still be entered.
	await page.getByText('Betaling toevoegen', { exact: true }).click();
	await amount.fill('abc');
	await page.getByRole('button', { name: 'Betaling opslaan' }).click();
	await expect(page.getByText('Vul een bedrag in, bijvoorbeeld 85,00.')).toBeVisible();
	await amount.fill('114,95');
	await page.getByRole('button', { name: 'Betaling opslaan' }).click();
	// More than is open, so it is asked first.
	await page.getByRole('dialog').getByRole('button', { name: 'Toch vastleggen' }).click();
	await expect(owed).toBeVisible();
	await expect(page.locator('.badge')).toHaveText('Terugbetalen');

	// Removing it does not get in the way of entering it again.
	await page.getByRole('button', { name: /^Betaling van .* verwijderen$/ }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Ja, verwijderen' }).click();
	await expect(page.locator('.badge')).toHaveText('Gecrediteerd');
	await page.getByText('Betaling toevoegen', { exact: true }).click();
	await amount.fill('114,95');
	await page.getByRole('button', { name: 'Betaling opslaan' }).click();
	// More than is open, so it is asked first.
	await page.getByRole('dialog').getByRole('button', { name: 'Toch vastleggen' }).click();
	await expect(owed).toBeVisible();

	// The list and the credit note say that money has to go back.
	await page.goto('/invoices?show=open');
	await expect(row(page, 38)).toContainText('Terugbetalen');
	await page.goto('/invoices');
	await open(page, row(page, 39));
	await page.getByRole('link', { name: /^Nog terug te betalen: € 114,95/ }).click();
	await page.waitForURL(`**${invoicePath}`);

	await expect(amount).toHaveValue('114,95');
	await amount.fill('200');
	await page.getByRole('button', { name: 'Terugbetaling opslaan' }).click();
	await expect(page.getByText('U hoeft niet meer dan € 114,95 terug te betalen.')).toBeVisible();
	await amount.fill('100');
	await page.getByRole('button', { name: 'Terugbetaling opslaan' }).click();
	await expect(page.getByText(`Terugbetaald op ${todayShort}`)).toBeVisible();
	await expect(page.getByText('Nog terug te betalen: € 14,95')).toBeVisible();
	await expect(amount).toHaveValue('14,95');
	await page.getByRole('button', { name: 'Terugbetaling opslaan' }).click();
	await expect(page.locator('.badge')).toHaveText('Gecrediteerd');
	await expect(page.getByRole('button', { name: /^Betaling van .* verwijderen$/ })).toHaveCount(3);
});

test('a client with invoices stays; one without can be removed', async ({ page }) => {
	await signIn(page, '/contacts');
	await page.getByRole('link', { name: new RegExp(client.slice(0, 20)) }).click();
	await expect(row(page, 37)).toBeVisible();
	await expect(page.getByText('Contact verwijderen')).toHaveCount(0);

	await page.goto('/contacts/new');
	await page.getByLabel('Naam', { exact: true }).fill('Tijdelijke klant');
	await save(page);
	await page.getByText('Contact verwijderen').click();
	await page.getByRole('button', { name: 'Ja, verwijderen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Contacten' })).toBeVisible();
	await expect(page.getByText('Tijdelijke klant')).toHaveCount(0);
});

test('in the small-business scheme an invoice shows no VAT and says why', async ({ page }) => {
	await signIn(page, '/settings/vat');
	await page.getByRole('radio', { name: /^Kleineondernemersregeling/ }).check();
	await page.getByLabel('Geldt vanaf').fill(day());
	await save(page);
	await expect(page.getByText('Bedrijfsgegevens opgeslagen.')).toBeVisible();

	await newInvoice(page);
	await expect(vat(line(page, 1))).toHaveCount(0);
	// Work from before the change is still invoiced with VAT: the day of supply counts.
	await page.getByLabel(/^Leverdatum/).fill(day(-1));
	await expect(vat(line(page, 1))).toBeVisible();
	await page.getByLabel(/^Leverdatum/).fill('');
	await expect(vat(line(page, 1))).toHaveCount(0);
	await fillLine(page, 1, { description: 'Logo', price: '500' });
	await expect(page.locator('dl.totals')).toHaveText(/^\s*Totaal\s*€\s500,00\s*$/);
	await save(page);
	await expect(paper(page)).toContainText(
		'Vrijgesteld van btw op grond van de kleineondernemersregeling.'
	);
	await expect(paper(page)).not.toContainText('Subtotaal');

	// Over € 20.000 in a year the scheme ends: the draft warns before it is issued.
	await change(page);
	await fillLine(page, 1, { price: '20001' });
	await save(page);
	await expect(
		page.getByText(/Met deze factuur komt u dit jaar boven €\s20\.000,00 omzet\./)
	).toBeVisible();

	// The invoice that was issued before the change keeps its VAT, also when it is changed.
	await page.goto('/invoices?show=open');
	await open(page, row(page, 37));
	await expect(paper(page)).toContainText('21% btw over € 1.887,50');
	await change(page);
	await expect(vat(line(page, 1)).locator('option:checked')).toHaveText('21%');
	await save(page);
	await expect(page.getByText('De wijzigingen zijn opgeslagen.')).toBeVisible();
	await expect(paper(page)).toContainText('21% btw over € 1.887,50');
});

test('a screen that was left open cannot overwrite a newer invoice', async ({ page, context }) => {
	await signIn(page, '/invoices');
	await open(page, draftRow(page));
	const invoicePath = pathOf(page);

	// The same draft is changed in another window.
	const other = await context.newPage();
	await other.goto(`${invoicePath}/edit`);
	await fillLine(other, 1, { description: 'Logo en huisstijl' });
	await save(other);
	await expect(paper(other)).toContainText('Logo en huisstijl');

	// The first window still shows the old draft: issuing it is held back.
	await issue(page);
	await expect(
		page.getByText('Deze factuur is intussen gewijzigd en nog niet aangemaakt.', { exact: false })
	).toBeVisible();
	await expect(page.getByRole('heading', { level: 1, name: 'Conceptfactuur' })).toBeVisible();
	await expect(paper(page)).toContainText('Logo en huisstijl');

	// And a form that was filled in for the old draft is not saved over the new one.
	await change(page);
	await expect(page.getByRole('heading', { level: 1, name: 'Factuur wijzigen' })).toBeVisible();
	await other.goto(`${invoicePath}/edit`);
	await fillLine(other, 1, { price: '750' });
	await save(other);
	await expect(paper(other)).toContainText('€ 750,00');
	await fillLine(page, 1, { description: 'Iets heel anders' });
	await save(page);
	await expect(page.getByText(/^Deze factuur is intussen gewijzigd, /)).toBeVisible();
	// What was typed is still there. The way on is right at hand, and says that it goes.
	await expect(line(page, 1).getByLabel('Omschrijving')).toHaveValue('Iets heel anders');
	await page.getByRole('link', { name: 'Factuur opnieuw openen' }).click();
	await page
		.getByRole('dialog', { name: 'Weggaan zonder opslaan?' })
		.getByRole('button', { name: 'Ja, weggaan' })
		.click();
	await expect(paper(page)).toContainText('Logo en huisstijl');
	await expect(paper(page)).toContainText('€ 750,00');
	await other.close();
});

test('an issued invoice can be removed, after a warning', async ({ page }) => {
	await signIn(page);
	await newInvoice(page);
	await fillLine(page, 1, { description: 'Toch niet nodig', price: '10' });
	await save(page);
	await issue(page);
	const heading = page.getByRole('heading', { level: 1, name: /^Factuur \d{4}-\d{4}$/ });
	const made = (await heading.innerText()).replace('Factuur ', '');

	// The question says what goes, and nothing happens before the answer.
	await page.getByRole('button', { name: 'Factuur verwijderen' }).click();
	await expect(
		page.getByText(`Weet u zeker dat u factuur ${made} wilt verwijderen?`, { exact: false })
	).toBeVisible();
	await expect(page.getByText(/Verstuurde facturen moet u 7 jaar bewaren/)).toBeVisible();
	// It is the last invoice of the year, so its number is simply given out again.
	await expect(page.getByText(/Er ontbreekt daarna een nummer/)).toHaveCount(0);
	await page.getByRole('button', { name: 'Ja, verwijderen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Facturen' })).toBeVisible();
	await expect(page.getByText(`Factuur ${made} is verwijderd.`)).toBeVisible();
	await expect(page.getByRole('link', { name: new RegExp(made) })).toHaveCount(0);
	await expect(page.getByText('Toch niet nodig')).toHaveCount(0);
	await page.goto('/settings');
	await expect(page.getByRole('link', { name: `Volgend factuurnummer ${made}` })).toBeVisible();

	// Removing an earlier invoice would leave a gap in the numbers: the question says so.
	await page.goto('/invoices');
	await open(page, row(page, 37));
	await page.getByRole('button', { name: 'Factuur verwijderen' }).click();
	await expect(page.getByText(/Er ontbreekt daarna een nummer/)).toBeVisible();
	// The question can be put away again, and nothing is removed.
	await expect(page.getByRole('dialog')).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page.getByText(/Er ontbreekt daarna een nummer/)).toHaveCount(0);
	await expect(
		page.getByRole('heading', { level: 1, name: `Factuur ${number(37)}` })
	).toBeVisible();

	// An invoice with a credit note stays as long as the credit note is there.
	await page.goto('/invoices');
	await open(page, row(page, 38));
	await expect(page.getByRole('button', { name: 'Factuur verwijderen' })).toHaveCount(0);
	await page.goto('/invoices');
	await open(page, row(page, 39));
	await expect(page.getByRole('button', { name: 'Creditfactuur verwijderen' })).toBeVisible();
});

test('a save that does not reach the server keeps what was typed', async ({ page }) => {
	await signIn(page);
	await newInvoice(page);
	await fillLine(page, 1, { description: 'Tekst die niet weg mag', price: '10' });

	// The connection drops, as on a train.
	await page.route('**/invoices/new**', (route) =>
		route.request().method() === 'POST' ? route.abort() : route.continue()
	);
	await save(page);
	await expect(page.getByRole('alert')).toHaveText(
		'Opslaan is niet gelukt. Controleer uw verbinding en probeer het opnieuw.'
	);
	await expect(line(page, 1).getByLabel('Omschrijving')).toHaveValue('Tekst die niet weg mag');

	// With the connection back, trying again saves it.
	await page.unroute('**/invoices/new**');
	await save(page);
	await expect(paper(page)).toContainText('Tekst die niet weg mag');
	await page.getByRole('button', { name: 'Concept verwijderen' }).click();
	await page.getByRole('button', { name: 'Ja, verwijderen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Facturen' })).toBeVisible();
});

test('leaving a half-filled invoice is asked, an untouched one is not', async ({ page }) => {
	await signIn(page, '/invoices');
	const costs = page.getByRole('navigation', { name: 'Hoofdmenu' }).getByText('Kosten');
	const question = page.getByRole('dialog', { name: 'Weggaan zonder opslaan?' });
	const start = async () => {
		await page.goto('/invoices');
		await page.getByRole('link', { name: 'Nieuwe factuur' }).click();
		await expect(page.getByRole('heading', { level: 1, name: 'Nieuwe factuur' })).toBeVisible();
	};

	// Nothing was typed, also when it was sent like that: nothing is asked.
	await start();
	await save(page);
	await expect(page.getByText('Controleer de gemarkeerde velden.')).toBeVisible();
	await costs.click();
	await expect(page.getByRole('heading', { level: 1, name: 'Kosten' })).toBeVisible();

	// What was typed is asked about, also when it came back with a mistake.
	await start();
	await fillLine(page, 1, { description: 'Niet kwijtraken', price: '10' });
	await save(page);
	await expect(page.getByText('Controleer de gemarkeerde velden.')).toBeVisible();
	await costs.click();
	await expect(question).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(question).toBeHidden();
	await expect(line(page, 1).getByLabel('Omschrijving')).toHaveValue('Niet kwijtraken');

	// The button of the browser to go back is no way around it.
	await page.goBack();
	await question.getByRole('button', { name: 'Ja, weggaan' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Facturen' })).toBeVisible();
	expect(pathOf(page)).toBe('/invoices');

	// "Annuleren" is an answer already.
	await start();
	await page.getByRole('button', { name: 'Regel toevoegen' }).click();
	await page.getByRole('link', { name: 'Annuleren' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Facturen' })).toBeVisible();
	await expect(question).toHaveCount(0);
});

test('a draft of last year says what issuing it means, before it is issued', async ({ page }) => {
	const last = year - 1;
	const newYearsEve = `31 december ${last}`;
	const filed = 'De btw-aangifte over deze periode is al ingediend.';
	/** Starts an invoice with the date of New Year's Eve. */
	const oldDraft = async () => {
		await newInvoice(page);
		await page.getByLabel('Factuurdatum').fill(`31-12-${last}`);
		await fillLine(page, 1, { description: 'Onderhoud december', price: '100' });
		await save(page);
		await expect(page.getByText(`De factuurdatum is ${newYearsEve}.`)).toBeVisible();
	};
	await signIn(page);
	await oldDraft();

	// Last year was done in another program: its numbers can still be counted on from.
	await expect(
		page.getByText(`Het eerste factuurnummer van ${last} wordt ${last}-0001.`)
	).toBeVisible();
	await expect(page.getByText(filed)).toHaveCount(0);
	const firstPath = pathOf(page);

	// A screen that was opened from the settings and stayed open over New Year still says last
	// year. Saving it leaves that year alone.
	await page.goto('/settings/invoice-number');
	await page
		.locator('input[name="year"]')
		.evaluate((field: HTMLInputElement, value) => (field.value = value), String(last));
	await page.getByLabel('Volgend factuurnummer').fill('50');
	await save(page);
	await expect(page.locator('input[name="year"]')).toHaveValue(String(year));
	await page.goto(firstPath);
	await expect(
		page.getByText(`Het eerste factuurnummer van ${last} wordt ${last}-0001.`)
	).toBeVisible();

	await page.getByRole('link', { name: 'Ander nummer instellen' }).click();
	await expect(page.getByText(`Nog geen facturen in ${last}.`)).toBeVisible();
	await page.getByLabel('Volgend factuurnummer').fill('12');
	await save(page);
	await expect(
		page.getByText(`Het eerste factuurnummer van ${last} wordt ${last}-0012.`)
	).toBeVisible();
	await issue(page);
	await expect(page.getByText(`Factuur ${last}-0012 is aangemaakt.`)).toBeVisible();
	const invoicePath = pathOf(page);
	// From now on that year counts on by itself; the screen is for this year again.
	await page.goto(`/settings/invoice-number?year=${last}`);
	await expect(page.getByText(`Laatst gebruikt: ${number(39)}.`)).toBeVisible();

	// Another draft of that day stays open while the return is filed in a second window. The
	// button then says so first: the draft itself was not changed.
	await oldDraft();
	const secondPath = pathOf(page);
	const other = await page.context().newPage();
	await other.goto(`/vat/${last}-4`);
	await other.getByRole('button', { name: 'Markeren als ingediend' }).click();
	await expect(other.getByText(/^Ingediend op/)).toBeVisible();
	await other.close();
	await expect(page.getByText(filed)).toHaveCount(0);
	await page.getByRole('button', { name: 'Factuur aanmaken' }).click();
	await expect(page.getByText('Deze factuur is nog niet aangemaakt.')).toBeVisible();
	await expect(page.getByText(`${filed} Deze factuur wijzigt die aangifte.`)).toBeVisible();
	await expect(page.getByRole('heading', { level: 1, name: 'Conceptfactuur' })).toBeVisible();

	// The invoice itself just shows; the return is mentioned when it is about to change.
	await page.goto(invoicePath);
	await expect(page.getByRole('heading', { level: 1, name: `${last}-0012` })).toBeVisible();
	await expect(page.getByText(filed)).toHaveCount(0);
	const question = page.getByRole('dialog');
	await page.getByRole('button', { name: 'Factuur verwijderen' }).click();
	await expect(question.getByText(filed)).toBeVisible();
	await question.getByRole('button', { name: 'Annuleren' }).click();
	await page.getByRole('link', { name: 'Wijzigen', exact: true }).click();
	await expect(question.getByText(filed)).toBeVisible();
	await question.getByRole('link', { name: 'Ja, wijzigen' }).click();
	await page.getByLabel('Referentie').fill('PO-12');
	await save(page);
	await expect(page.getByText('De wijzigingen zijn opgeslagen.')).toBeVisible();
	await expect(page.getByText(filed)).toBeVisible();

	// The draft says it from the start now, and can be dated today instead.
	await page.goto(secondPath);
	await expect(page.getByText(`${filed} Deze factuur wijzigt die aangifte.`)).toBeVisible();
	await expect(page.getByText(/eerste factuurnummer/)).toHaveCount(0);
	await page.getByRole('button', { name: 'Op vandaag zetten' }).click();
	await expect(page.getByText('De factuurdatum is')).toHaveCount(0);
	await expect(page.getByText(filed)).toHaveCount(0);
	await expect(paper(page)).toContainText(`Factuurdatum ${todayInWords}`);
	await expect(paper(page)).toContainText(`Leverdatum ${newYearsEve}`);
	await page.getByRole('button', { name: 'Concept verwijderen' }).click();
	await page.getByRole('button', { name: 'Ja, verwijderen' }).click();
	await expect(page.getByText('Het concept is verwijderd.')).toBeVisible();
});

test('on a phone a discount is typed without a minus key', async ({ browser }) => {
	const context = await browser.newContext({ ...devices['iPhone 13'], locale: 'nl-NL' });
	const page = await context.newPage();
	await signIn(page);
	await newInvoice(page);
	await fillLine(page, 1, { description: 'Logo', price: '100' });
	await page.getByRole('button', { name: 'Regel toevoegen' }).tap();
	await line(page, 2).getByLabel('Omschrijving').fill('Korting');
	const turn = line(page, 2).getByRole('button', { name: 'Plus of min' });

	// Before the amount: the minus waits for what is typed next.
	await turn.tap();
	await expect(price(line(page, 2))).toBeFocused();
	await page.keyboard.type('25');
	await expect(price(line(page, 2))).toHaveValue('-25');
	await expect(page.locator('dl.totals')).toContainText('€ 75,00');
	// Or after it, and back again.
	await turn.tap();
	await expect(price(line(page, 2))).toHaveValue('25');
	await expect(page.locator('dl.totals')).toContainText('€ 125,00');
	await turn.tap();
	await expect(page.locator('dl.totals')).toContainText('€ 75,00');
	await context.close();
});

test('on a small phone nothing sticks out sideways', async ({ browser }) => {
	const context = await browser.newContext({
		...devices['iPhone SE'],
		viewport: { width: 320, height: 568 },
		locale: 'nl-NL'
	});
	const page = await context.newPage();
	await signIn(page);
	const paths = [
		'/',
		'/invoices',
		'/invoices/new',
		'/contacts',
		'/contacts/new',
		'/settings/invoice-number'
	];
	await page.goto('/invoices');
	for (const link of await page
		.getByRole('link', { name: new RegExp(`${number(37)}|${number(38)}|^Concept(?!en)`) })
		.all()) {
		const path = (await link.getAttribute('href'))!;
		paths.push(path, `${path}/edit`);
	}
	expect(paths.length).toBeGreaterThan(9);
	for (const path of paths) {
		await page.goto(path);
		const sideways = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(sideways, path).toBeLessThanOrEqual(0);
	}
	await context.close();
});
