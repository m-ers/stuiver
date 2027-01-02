import { expect, test, type Page } from '@playwright/test';
import { camt, type Entry } from '../../src/lib/bank/samples.ts';

// One installation in which a business reads in its bank file and says what each line
// is. The tests follow each other.
test.describe.configure({ mode: 'serial' });

const password = 'correct paard batterij';

const entries: Entry[] = [
	{ ref: '1', amount: '1210.00', way: 'CRDT', name: 'Bakkerij Jansen', text: 'Factuur 2026-0001' },
	{ ref: '2', amount: '36.30', way: 'DBIT', name: 'KPN B.V.', text: 'Abonnement april' },
	{ ref: '3', amount: '500.00', way: 'DBIT', name: 'S. Studio', text: 'Naar privé' },
	{ ref: '4', amount: '210.00', way: 'DBIT', name: 'Belastingdienst', text: 'Btw 1e kwartaal' }
];
const file = (name: string, content: string) => ({
	name,
	mimeType: 'text/xml',
	buffer: Buffer.from(content)
});

async function signIn(page: Page, path = '/') {
	await page.goto('/login');
	await page.getByLabel('Wachtwoord').fill(password);
	await page.getByRole('button', { name: 'Inloggen' }).click();
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' })).toBeVisible();
	if (path !== '/') await page.goto(path);
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const save = (page: Page) => button(page, 'Opslaan').click();
const line = (page: Page, name: string) => page.getByRole('link', { name: new RegExp(name) });

async function read(page: Page, content: string) {
	// Choosing a file is all it takes.
	await page.getByLabel('Bestand inlezen').setInputFiles(file('april.xml', content));
}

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

	await page.goto('/contacts/new');
	await page.getByLabel('Naam', { exact: true }).fill('Bakkerij Jansen');
	await page.getByLabel('Straat en huisnummer').fill('Straat 2');
	await page.getByLabel('Postcode').fill('1234 AB');
	await page.getByLabel('Plaats').fill('Utrecht');
	await save(page);

	await page.goto('/invoices/new');
	await page.getByLabel('Klant').click();
	await page.getByRole('option', { name: 'Bakkerij Jansen' }).click();
	await page.getByLabel('Factuurdatum').fill('20-03-2026');
	await page.getByLabel('Omschrijving').fill('Werk');
	await page.getByLabel('Prijs').fill('1000');
	await save(page);
	await button(page, 'Factuur aanmaken').click();
	await expect(page.getByText('Factuur 2026-0001 is aangemaakt.')).toBeVisible();
});

test('nothing of the bank can be seen without signing in', async ({ page }) => {
	for (const path of [
		'/bank',
		'/bank/1',
		'/bank/1/cost',
		'/bank/1/transfer',
		'/bank/opening',
		'/bank/confirm',
		'/bank/accounts/new'
	]) {
		await page.goto(path);
		expect(new URL(page.url()).pathname, path).toBe('/login');
	}
});

test('a file that cannot be read is refused, then a statement is read in once', async ({
	page
}) => {
	await signIn(page, '/bank');
	await read(page, '<!DOCTYPE x><Document/>');
	await expect(page.getByText('beschadigd of onvolledig')).toBeVisible();
	await read(page, camt(entries));
	await expect(page.getByText('4 regels ingelezen.')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Te verwerken (4)' })).toBeVisible();
	await expect(page.getByText('Past bij factuur 2026-0001')).toBeVisible();
	await read(page, camt(entries));
	await expect(page.getByText('0 regels ingelezen. 4 regels stonden er al.')).toBeVisible();
});

test('a payment of an invoice is confirmed, undone and confirmed again', async ({ page }) => {
	await signIn(page, '/bank');
	await line(page, 'Bakkerij Jansen').click();
	await button(page, 'Betaling vastleggen').click();
	await expect(page.getByText('De regel is verwerkt.')).toBeVisible();
	await page.getByRole('link', { name: 'Bekijken' }).click();
	await expect(page.getByRole('heading', { name: 'Bakkerij Jansen' })).toBeVisible();
	await button(page, 'Ongedaan maken').click();
	await page.getByRole('dialog').getByRole('button', { name: 'Ja, ongedaan maken' }).click();
	await expect(page.getByRole('link', { name: 'Te verwerken (4)' })).toBeVisible();
	await line(page, 'Bakkerij Jansen').click();
	await button(page, 'Betaling vastleggen').click();
	await page.goto('/invoices');
	await expect(line(page, '2026-0001')).toContainText('Betaald');
});

test('a new cost is filled in from the line; private money and VAT', async ({ page }) => {
	await signIn(page, '/bank');
	await line(page, 'KPN').click();
	await page.getByRole('link', { name: 'Nieuwe kosten' }).click();
	await expect(page.getByLabel('Leverancier')).toHaveValue('KPN B.V.');
	await expect(page.getByLabel('Bedrag inclusief btw')).toHaveValue('36,30');
	await expect(page.getByLabel('Betaald met')).toHaveCount(0);

	// The VAT of a supplier that is not known yet is asked, not guessed. Insurers charge none.
	const vat = page.getByLabel('Btw', { exact: true });
	const category = page.getByLabel('Categorie');
	await expect(vat).toHaveValue('');
	await category.selectOption({ label: 'Verzekeringen' });
	await expect(vat).toHaveValue('none');
	await category.selectOption({ label: 'Telefoon en internet' });
	await expect(vat).toHaveValue('');
	await save(page);
	await expect(page.getByText('Kies de btw.')).toBeVisible();
	await vat.selectOption('high');
	await category.selectOption({ label: 'Verzekeringen' });
	await expect(vat).toHaveValue('high');
	await expect(page.getByText('Assurantiebelasting is geen btw.')).toBeVisible();
	await category.selectOption({ label: 'Telefoon en internet' });
	await save(page);

	await line(page, 'S. Studio').click();
	await button(page, 'Privéopname').click();
	await line(page, 'Belastingdienst').click();
	await button(page, 'Btw betaald aan de Belastingdienst').click();
	await expect(page.getByText('Alles is verwerkt.')).toBeVisible();

	await page.getByRole('link', { name: 'Verwerkt', exact: true }).click();
	await expect(page.getByText('Kosten van KPN B.V.')).toBeVisible();
	await line(page, 'KPN').click();
	await page.getByRole('link', { name: 'Kosten van KPN B.V.' }).click();
	await expect(page.getByRole('link', { name: /Betaald via de bank/ })).toBeVisible();
});

test('a payment of VAT is tied to the return that was filed', async ({ page }) => {
	await signIn(page, '/vat/2026-1');
	await button(page, 'Markeren als ingediend').click();
	await expect(page.getByText(/^Ingediend op/)).toBeVisible();
	await page.goto('/bank?show=done');
	await line(page, 'Belastingdienst').click();
	await button(page, 'Ongedaan maken').click();
	await expect(page.getByText('Past bij de btw over 1e kwartaal 2026')).toBeVisible();
	await line(page, 'Belastingdienst').click();
	await button(page, 'Betaald vastleggen').click();
	await expect(page.getByText('De regel is verwerkt.')).toBeVisible();
	await page.goto('/vat/2026-1');
	await page.getByRole('link', { name: 'Betaald op 2 april 2026' }).click();
	await expect(page.getByRole('link', { name: 'Btw over 1e kwartaal 2026' })).toBeVisible();
});

test('the opening balance makes the balance equal to that of the bank', async ({ page }) => {
	await signIn(page, '/bank');
	await page.getByRole('link', { name: 'Beginsaldo invullen' }).click();
	await expect(page.getByLabel('Saldo')).toHaveValue('1000,00');
	await save(page);
	// 1000 + 1210 - 36,30 - 500 - 210 = 1463,70.
	await expect(
		page.getByRole('listitem').filter({ hasText: 'Saldo volgens Stuiver' })
	).toContainText('1.463,70');
});

test('removing a file keeps what another file also holds', async ({ page }) => {
	await signIn(page, '/bank');
	const rent: Entry = { ref: '5', amount: '2.50', way: 'CRDT', name: 'Spaarrente' };
	await read(page, camt([entries[3]!, rent]));
	await expect(page.getByText('1 regel ingelezen. 1 regel stond er al.')).toBeVisible();
	// The first file has booked lines of its own; the second holds one new line.
	await expect(page.getByRole('button', { name: /april\.xml verwijderen/ })).toHaveCount(1);
	await page.getByRole('button', { name: /april\.xml verwijderen/ }).click();
	const question = page.getByRole('dialog');
	await expect(question).toContainText('behalve regels die ook in een ander bestand staan');
	await question.getByRole('button', { name: 'Ja, verwijderen' }).click();
	await expect(line(page, 'Spaarrente')).toHaveCount(0);
	await page.getByRole('link', { name: 'Verwerkt', exact: true }).click();
	await expect(line(page, 'Belastingdienst')).toBeVisible();
});

test('on a phone the menu fits and the settings stand at the top', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await signIn(page, '/bank?show=done');
	const wider = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(wider).toBeLessThanOrEqual(0);
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' }).getByRole('link')).toHaveCount(
		6
	);
	await page.getByRole('link', { name: 'Instellingen' }).click();
	await expect(page.getByRole('heading', { name: 'Instellingen' })).toBeVisible();
});

async function invoice(page: Page, price: string) {
	await page.goto('/invoices/new');
	await page.getByLabel('Klant').click();
	await page.getByRole('option', { name: 'Bakkerij Jansen' }).click();
	await page.getByLabel('Factuurdatum').fill('25-03-2026');
	await page.getByLabel('Omschrijving').fill('Werk');
	await page.getByLabel('Prijs').fill(price);
	await save(page);
	await button(page, 'Factuur aanmaken').click();
	await expect(page.getByText(/is aangemaakt/)).toBeVisible();
}

const wider = (page: Page) =>
	page.evaluate(() =>
		Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
	);

test('one transfer is divided over two invoices, on a phone', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await signIn(page);
	await invoice(page, '1000');
	await invoice(page, '1000');
	await page.goto('/bank');
	const transfer: Entry = { ref: '6', amount: '2420.00', way: 'CRDT', name: 'Bakkerij Jansen' };
	await read(page, camt([transfer]));
	await expect(page.getByText('Past bij facturen 2026-0002 en 2026-0003')).toBeVisible();
	await line(page, '2\\.420,00').click();

	// All of it on one invoice is asked first.
	await page.getByRole('link', { name: 'Anders verdelen' }).click();
	const first = page.getByRole('checkbox', { name: /2026-0002/ });
	const second = page.getByRole('checkbox', { name: /2026-0003/ });
	await expect(first).toBeChecked();
	await second.uncheck();
	await expect(page.getByText(/Nog te verdelen: €\s1\.210,00/)).toBeVisible();
	await page.getByLabel('Bedrag voor factuur 2026-0002').fill('2420');
	await button(page, 'Vastleggen').click();
	const question = page.getByRole('dialog');
	await expect(question).toContainText(/Op factuur 2026-0002 staat €\s1\.210,00 open/);
	expect(await wider(page)).toBe(0);
	await question.getByRole('button', { name: 'Annuleren' }).click();
	await expect(question).toHaveCount(0);

	await page.getByLabel('Bedrag voor factuur 2026-0002').fill('1210');
	await second.check();
	await expect(page.getByLabel('Bedrag voor factuur 2026-0003')).toHaveValue('1210,00');
	await expect(page.getByText(/Nog te verdelen: €\s0,00/)).toBeVisible();
	expect(await wider(page)).toBe(0);
	await button(page, 'Vastleggen').click();
	await expect(page.getByText('De regel is verwerkt.')).toBeVisible();

	await page.getByRole('link', { name: 'Bekijken' }).click();
	await expect(page.getByRole('link', { name: /factuur 2026-0003/ })).toBeVisible();
	await button(page, 'Ongedaan maken').click();
	await expect(question).toContainText('De betalingen bij de facturen worden ook verwijderd.');
	await question.getByRole('button', { name: 'Ja, ongedaan maken' }).click();

	// The suggestion does the same in one press.
	await line(page, '2\\.420,00').click();
	expect(await wider(page)).toBe(0);
	await button(page, 'Zo vastleggen').click();
	await expect(page.getByText('De regel is verwerkt.')).toBeVisible();
	await page.goto('/invoices');
	await expect(line(page, '2026-0002')).toContainText('Betaald');
	await expect(line(page, '2026-0003')).toContainText('Betaald');
});

test('more than is open is booked on one invoice only after a yes', async ({ page }) => {
	await signIn(page);
	await invoice(page, '100');
	await page.goto('/bank');
	await read(page, camt([{ ref: '7', amount: '150.00', way: 'CRDT', name: 'Jansen' }]));
	await line(page, '150,00').click();
	await button(page, 'Betaling vastleggen').click();
	const question = page.getByRole('dialog');
	await expect(question).toContainText(/Dan moet u €\s29,00 terugbetalen/);
	await question.getByRole('button', { name: 'Toch vastleggen' }).click();
	await expect(page.getByText('De regel is verwerkt.')).toBeVisible();
});

test('what is certain is checked on one screen and booked in one go', async ({ page }) => {
	await signIn(page);
	await invoice(page, '200');
	await invoice(page, '300');
	await page.goto('/bank');
	await read(
		page,
		camt([
			{ ref: '20', amount: '242.00', way: 'CRDT', name: 'Jansen Holding', text: '2026-0005' },
			{ ref: '21', amount: '363.00', way: 'CRDT', name: 'Bakkerij Jansen' },
			{ ref: '22', amount: '25.00', way: 'CRDT', name: 'Bakkerij Smit', text: 'taart' }
		])
	);
	await expect(page.getByText('3 regels ingelezen.')).toBeVisible();
	await expect(line(page, 'Jansen Holding')).toContainText('Past bij factuur 2026-0005');
	// Another bakery is not the client.
	await expect(line(page, 'Bakkerij Smit')).not.toContainText('Past bij');

	const behind = await page.context().newPage();
	await behind.goto('/bank/confirm');
	await page.getByRole('link', { name: '2 voorstellen controleren' }).click();
	const first = page.getByRole('checkbox', { name: /2026-0005/ });
	const second = page.getByRole('checkbox', { name: /2026-0006/ });
	await expect(first).toBeChecked();
	// Enter on a tick books nothing: only the button does.
	await second.press('Enter');
	await second.press('Space');
	await expect(second).not.toBeChecked();
	await button(page, 'Vastleggen (1)').click();
	await expect(page.getByText('1 regel is verwerkt.')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Te verwerken (2)' })).toBeVisible();
	// A second screen that still shows it books it no second time, and does not call it undone.
	await behind.getByRole('checkbox', { name: /2026-0006/ }).uncheck();
	await button(behind, 'Vastleggen (1)').click();
	await expect(behind.getByRole('link', { name: 'Te verwerken (2)' })).toBeVisible();
	await expect(behind.getByText('Niet verwerkt')).toHaveCount(0);
	await behind.close();
	await page.goto('/invoices');
	await expect(line(page, '2026-0005')).toContainText('Betaald');
	await expect(line(page, '2026-0006')).not.toContainText('Betaald');
});

test('an invoice says that its payment is on the bank, and is paid with it', async ({ page }) => {
	await signIn(page, '/invoices');
	await line(page, '2026-0006').click();
	await expect(
		page.getByText(/Op 2 april 2026 is €\s363,00 bijgeschreven van Bakkerij Jansen\./)
	).toBeVisible();
	await button(page, 'Koppelen').click();
	await expect(page.getByText('Betaald', { exact: true })).toBeVisible();
	await expect(page.getByText('Koppelen aan de bank')).toHaveCount(0);
	await page.goto('/bank/confirm');
	await expect(page.getByText('Er zijn geen voorstellen meer.')).toBeVisible();
	await expect(button(page, 'Vastleggen (0)')).toHaveCount(0);
});

test('after a line the list stands at the next one, with a way back', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await signIn(page, '/bank');
	const shops = Array.from({ length: 15 }, (_, n): Entry => {
		const day = String(28 - n).padStart(2, '0');
		return {
			ref: `s${n}`,
			date: `2026-04-${day}`,
			amount: '5.00',
			way: 'DBIT',
			name: `Winkel ${day}`
		};
	});
	await read(page, camt(shops));
	await expect(page.getByText('15 regels ingelezen.')).toBeVisible();
	await line(page, 'Winkel 18').click();
	await button(page, 'Privéopname').click();
	const said = page.getByRole('listitem').filter({ hasText: 'De regel is verwerkt.' });
	await expect(said).toBeInViewport();
	await expect(said).toContainText('Nog 15 te verwerken.');
	const next = (row: typeof said) => row.locator('xpath=following-sibling::li[1]');
	await expect(next(said)).toContainText('Winkel 17');
	await expect(next(said)).toBeInViewport();

	await button(page, 'Ongedaan maken').click();
	const undone = page.getByRole('listitem').filter({ hasText: 'Ongedaan gemaakt.' });
	await expect(next(undone)).toContainText('Winkel 18');
	await expect(next(undone)).toBeInViewport();
	expect(await wider(page)).toBe(0);
});

test('a file of an unknown account asks whether it is a business account', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await signIn(page, '/bank');
	const savings = camt([{ ref: '8', amount: '1.00', way: 'CRDT', name: 'Nieuw' }], {
		iban: 'NL20INGB0001234567'
	});
	await read(page, savings);
	const question = page.getByRole('dialog');
	await expect(question).toContainText('NL20 INGB 0001 2345 67');
	await question.getByRole('button', { name: 'Nee, niet inlezen' }).click();
	await expect(page.getByText('Er is niets ingelezen.')).toBeVisible();
	// The same file can be chosen again, also after the question was put away.
	await read(page, savings);
	await question.press('Escape');
	// Gone from the page, not just closed: its answer goes along with the next file otherwise.
	await expect(page.locator('dialog')).toHaveCount(0);
	await read(page, savings);
	// Enter after typing a name is a yes.
	await question.getByLabel('Naam').fill('Spaarrekening');
	await question.getByLabel('Naam').press('Enter');
	await expect(page.getByText('1 regel ingelezen.')).toBeVisible();
	// On a phone the accounts are one line, that opens.
	const total = page.getByText('Totaal', { exact: true });
	await expect(total).toBeHidden();
	await page.getByText('Rekeningen', { exact: true }).click();
	await expect(total).toBeVisible();
	await expect(page.getByRole('link', { name: 'Spaarrekening', exact: true })).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});
