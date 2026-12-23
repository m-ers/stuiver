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
	await page.getByLabel('Bestand van uw bank').setInputFiles(file('april.xml', content));
	await button(page, 'Inlezen').click();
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
	await page.getByLabel('Btw-identificatienummer').fill('NL001234567B01');
	await page.getByLabel('IBAN').fill('NL91ABNA0417164300');
	await save(page);

	await page.goto('/clients/new');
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
	for (const path of ['/bank', '/bank/1', '/bank/1/cost', '/bank/opening']) {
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
	await page.getByLabel('Categorie').selectOption({ label: 'Telefoon en internet' });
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

test('the opening balance makes the balance equal to that of the bank', async ({ page }) => {
	await signIn(page, '/bank');
	await page.getByRole('link', { name: 'Beginsaldo invullen' }).click();
	await expect(page.getByLabel('Saldo')).toHaveValue('1000,00');
	await save(page);
	// 1000 + 1210 - 36,30 - 500 - 210 = 1463,70.
	await expect(page.getByText(/1\.463,70/).first()).toBeVisible();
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
	expect(wider).toBe(0);
	await expect(page.getByRole('navigation', { name: 'Hoofdmenu' }).getByRole('link')).toHaveCount(
		6
	);
	await page.getByRole('link', { name: 'Instellingen' }).click();
	await expect(page.getByRole('heading', { name: 'Instellingen' })).toBeVisible();
});
