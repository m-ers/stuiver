<h1>
  <img src="static/icon-192.png" alt="" width="40" align="top" />
  Stuiver
</h1>

**Eenvoudige boekhouding voor de eenmanszaak, op je eigen server.** Facturen, kosten met bon,
btw-aangifte en jaarcijfers. Alles staat in één map en Stuiver stuurt niets naar diensten van
anderen.

_Self-hosted bookkeeping for Dutch sole traders: invoices, expenses, VAT returns and yearly
figures. The app is in Dutch; code and comments are in English. MIT licensed._

<img src="docs/screenshots/desktop-overview.png" alt="Het overzicht: btw-aangifte, omzet en kosten per maand en openstaande facturen" />

> **Nog jong.** Stuiver is nieuw en niet door een boekhouder gecontroleerd. Vergelijk je eerste
> btw-aangifte en jaarcijfers met een eigen berekening voordat je erop vertrouwt. Niet getest
> met echte bankbestanden, een echte Pocket ID of een echte iPhone. Stuiver rekent met de
> cijfers van 2026 en (voorlopig) 2027, en ondersteunt geen verkoop aan bedrijven in andere
> EU-landen.

## Wat het kan

- **Facturen** als pdf, met je eigen logo (in de grootte die jij kiest), doorlopende nummering,
  creditfacturen, deelbetalingen en terugbetalingen. Geef een regel desgewenst een eigen datum
  of periode, bijvoorbeeld voor een jaarabonnement. Kopieer een vorige factuur, of deel de pdf
  vanaf je telefoon (via `https`).
- **Kosten**: een bon die al betaald is, of een inkoopfactuur met vervaldatum die openstaat
  tot je hem betaalt. Voeg een foto of pdf toe door te kiezen of te slepen, of bewaar eerst
  alleen de bon als concept. Ook btw verlegd en aankopen in het buitenland.
- **Afschrijven**: een aankoop vanaf € 450 (zonder de btw die je terugvraagt) die langer dan een
  jaar meegaat, verdeel je over meerdere jaren.
- **Btw-aangifte** per maand, kwartaal of jaar: de bedragen per rubriek, die je zelf overneemt
  bij de Belastingdienst. Daarna blijft in beeld wat je nog moet betalen. Ook met de
  kleineondernemersregeling (KOR) of vrijstelling. De rubrieken 1c, 1d (privégebruik) en 3a tot
  en met 3c rekent Stuiver niet uit: vul die zelf in als ze voor je gelden. De btw telt op de
  factuurdatum. Voor particuliere klanten telt de dag van het werk, dus dateer hun factuur op
  die dag.
- **Bank**: lees een CAMT.053-bestand in, of csv van ING of Rabobank, en bevestig wat elke regel
  was. Regels die zeker bij een factuur of bij kosten passen, controleer je in één lijst en leg
  je samen vast. Eén betaling mag over meerdere facturen verdeeld worden. Je kunt meerdere
  zakelijke rekeningen hebben, bijvoorbeeld een spaarrekening voor de btw: overboekingen
  daartussen tellen niet als omzet of kosten.
- **Contacten**: klanten en leveranciers in één lijst, met wat je nog moet ontvangen en betalen.
- **Jaaroverzicht**: winst-en-verliesrekening, balans en journaal. Omzet telt op de
  leverdatum, of op de factuurdatum als die niet is ingevuld. De omzet van een regel met een
  periode wordt over die periode verdeeld.
- **Eigen gegevens**: export per jaar, back-up en terugzetten.
- **Op je telefoon** net zo goed als op je computer, licht of donker.

<table>
  <tr>
    <td><img src="docs/screenshots/desktop-invoice.png" alt="Een factuur met logo en een deelbetaling" /></td>
    <td><img src="docs/screenshots/desktop-bank.png" alt="Twee bankrekeningen en ingelezen regels met voorstellen" /></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/desktop-cost-receipt.png" alt="Kosten met de bon ernaast" /></td>
    <td><img src="docs/screenshots/desktop-vat.png" alt="De btw-aangifte per rubriek" /></td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/phone-overview.png" alt="Het overzicht op een telefoon" width="260" />
  <img src="docs/screenshots/phone-cost-receipt.png" alt="Kosten met bon op een telefoon" width="260" />
</p>

## Snel starten

Je hebt een computer of server met [Docker](https://docs.docker.com/get-docker/) nodig. De
image werkt op `amd64` (de meeste pc's en servers) en op `arm64` (zoals een Raspberry Pi met
een 64-bits systeem, of een Mac met Apple silicon).

```bash
mkdir stuiver && cd stuiver
curl -O https://raw.githubusercontent.com/m-ers/stuiver/main/compose.yaml
docker compose up -d
```

Open <http://localhost:3000> en maak je account aan. Gebruik je Dockge of Portainer, plak dan
de inhoud van [`compose.yaml`](compose.yaml) in een nieuwe stack.

**Draait Stuiver op een andere computer dan waarop je hem opent?** Pas dan in `compose.yaml`
`ORIGIN` aan naar precies het adres in je browser, bijvoorbeeld `http://mijnserver:3000`, en
start opnieuw met `docker compose up -d`. Is poort 3000 al bezet, verander dan het eerste
getal onder `ports` en het getal in `ORIGIN`.

> **Zet Stuiver niet open op internet.** Wie een nieuwe installatie als eerste opent, stelt het
> wachtwoord in. Gebruik het binnen je eigen netwerk of via een VPN zoals
> [Tailscale](https://tailscale.com).

### Je eerste stappen

1. Vul onder **Instellingen** bij **Bedrijfsgegevens**, **Btw** en **Betaalgegevens** je
   gegevens in. Een logo (PNG, JPG of SVG) zet je erbij onder **Factuuropmaak**.
2. Voeg een contact toe en maak je eerste factuur.
3. Maak een foto van een bon bij **Kosten**.
4. Lees bij **Bank** een bestand van je bank in en vul per rekening het beginsaldo in. Bij een
   onbekende rekening vraagt Stuiver eerst of die zakelijk is. Lees geen privérekening in.

Begin je halverwege het jaar, zet dan bij Instellingen het volgende factuurnummer goed, en
markeer in het menu **Btw** de aangiftes die je al elders hebt gedaan als ingediend en betaald.
Voer eerst de facturen en kosten van die periode in en markeer daarna: wat je later invoert,
ziet Stuiver als een correctie.

### Bijwerken

Zorg eerst voor een back-up (zie [Gegevens en back-up](#gegevens-en-back-up)) en kijk onder
**Instellingen** welke versie je nu hebt: onderaan staat `Commit` met een code van zeven
tekens. Werk dan bij in de map van `compose.yaml`:

```bash
docker compose pull && docker compose up -d
```

`latest` volgt de ontwikkeling op de hoofdtak.

### Terug naar de vorige versie

Zet in `compose.yaml` achter `image` de code van de oude versie, zoals
`ghcr.io/m-ers/stuiver:sha-1a2b3c4`, en voer `docker compose up -d` uit.

Heeft de nieuwe versie de database aangepast, dan start de oude niet meer en staat dat in het
logboek (`docker compose logs stuiver`). Zet dan ook de kopie van vóór de update terug,
`stuiver-before-upgrade-<nummer>.db`, met de stappen onder [Terugzetten](#terugzetten). Na
stap 2 vind je die in `data-oud/backup`. Wat je na de update hebt ingevoerd, staat er niet in.

### Achter een reverse proxy

Zet `ORIGIN` op het `https`-adres. Zet je er ook `ADDRESS_HEADER: x-forwarded-for` en
`XFF_DEPTH: '1'` bij, dan telt de rem op verkeerde wachtwoorden per apparaat. Doe dat alleen
als Stuiver niet buiten de proxy om te bereiken is.

## Inloggen met Pocket ID

Dit hoeft niet. Met [Pocket ID](https://pocket-id.org) log je ook in met een passkey. Je
wachtwoord blijft werken, ook als Pocket ID uit staat.

1. Maak in Pocket ID een OIDC-client aan met als callback-URL het adres uit `ORIGIN` met
   `/auth/pocket-id/callback` erachter, bijvoorbeeld
   `https://stuiver.voorbeeld.ts.net/auth/pocket-id/callback`. Maak een client secret aan.
2. Vul in `compose.yaml` `OIDC_ISSUER` (het adres van Pocket ID), `OIDC_CLIENT_ID` en
   `OIDC_CLIENT_SECRET` in en start Stuiver opnieuw met `docker compose up -d`.
3. Vul `OIDC_SUBJECT` in: het ID van jouw account. Je vindt het door één keer op "Inloggen
   met Pocket ID" te klikken. Stuiver weigert dan nog, en zet het ID in het logboek
   (`docker compose logs stuiver`). Controleer of de gebruikersnaam erbij die van jou is,
   vul het ID in en start opnieuw.

Alleen dat ene account komt binnen. Goed om te weten:

- Pocket ID moet via `https` bereikbaar zijn, ook vanuit de container van Stuiver.
- Open je Stuiver zelf via `http`, dan weigert Pocket ID de callback-URL, tenzij je daar
  `ALLOW_INSECURE_CALLBACK_URLS=true` zet. Liever gebruik je ook voor Stuiver `https`.
- Stuiver verwacht alle adressen van Pocket ID onder `OIDC_ISSUER`. Een afwijkende
  `INTERNAL_APP_URL` in Pocket ID werkt daarom niet.
- Uitloggen in Stuiver of het wachtwoord opnieuw instellen sluit Pocket ID niet buiten: wie
  bij jouw Pocket ID-account kan, komt daarna gewoon weer binnen. Wil je dat niet, maak dan
  `OIDC_SUBJECT` leeg in `compose.yaml` en start opnieuw met `docker compose up -d`. Wie al
  ingelogd is, blijft dat; stel daarna ook je wachtwoord opnieuw in om alle apparaten uit te
  loggen.

## Gegevens en back-up

Alles staat in de map `data` naast `compose.yaml`. Neem die map mee in je back-up.

**Goede back-ups zijn je eigen verantwoordelijkheid.** Stuiver bewaart je administratie alleen
op je eigen server, en je moet hem jaren kunnen laten zien. Houd de 3-2-1-regel aan:

- **3** exemplaren van je gegevens,
- op **2** verschillende soorten opslag,
- waarvan **1** ergens anders dan bij je thuis of op kantoor.

Versleutel de kopie die de deur uit gaat, en probeer af en toe of terugzetten echt lukt. Stuiver
is gratis software zonder garantie.

Stuiver zet in `data/backup/stuiver.db` een complete kopie van de database klaar: elk
kwartier als er iets is veranderd, en bij het stoppen. Lukt dat niet, bijvoorbeeld omdat de
schijf vol is, dan staat dat op het overzicht. Gebruik bij het terugzetten die kopie. Het
bestand `data/stuiver.db` zelf verandert terwijl Stuiver draait en kan daardoor in een
back-up onvolledig zijn.

Staat er bij het starten in `data/backup` een kopie met een andere inhoud dan de database, dan
overschrijft Stuiver die niet, maar bewaart hem als `stuiver-kept-<datum>.db`. Dat gebeurt
bijvoorbeeld als je een oude map hebt teruggezet, en soms na een stroomstoring. Ook
terugzetten doet dat met de kopie die er al staat. Mis je niets, dan mag zo'n bestand weg.

Voordat een nieuwe versie de database aanpast, bewaart Stuiver hem zoals hij was als
`data/backup/stuiver-before-upgrade-<nummer>.db`. Doe je dezelfde update later opnieuw, dan
komt daar een nieuwe kopie voor in de plaats. Gaat een update mis, zie dan
[Terug naar de vorige versie](#terug-naar-de-vorige-versie).

Je kunt ook zelf een back-up downloaden, onder **Instellingen > Exporteren en back-up**. Dat
bestand bevat je hele administratie en is niet versleuteld: bewaar het op een veilige plek.

### Terugzetten

Terugzetten kan alleen in een lege installatie, zodat je niet per ongeluk je administratie
overschrijft. Je hebt een gedownloade back-up nodig, of `data/backup/stuiver.db` uit de
back-up van je server.

1. Stop Stuiver:

   ```bash
   docker compose down
   ```

2. Staat er al een map `data`, zet die dan opzij en gooi hem nog niet weg:

   ```bash
   sudo mv data data-oud
   ```

3. Maak een lege map `data` en zet de back-up erin als `restore.db`. Vervang
   `pad/naar/back-up.db` door je eigen bestand:

   ```bash
   mkdir data
   sudo cp pad/naar/back-up.db data/restore.db
   ```

4. Zet de back-up terug en start Stuiver:

   ```bash
   docker compose run --rm stuiver node scripts/restore.js /data/restore.db
   docker compose up -d
   ```

5. Log in met het wachtwoord dat je had toen de back-up werd gemaakt. Controleer je
   facturen en kosten en verwijder daarna `data/restore.db`.
6. Heb je na het maken van de back-up nog facturen verstuurd? Die staan er niet in. Zet dan
   onder **Instellingen > Volgend factuurnummer** het nummer op één hoger dan dat van de
   laatste factuur die je echt hebt verstuurd, zodat je geen nummer twee keer gebruikt.

Mis je facturen of kosten, kijk dan of er in `data-oud/backup` een bestand
`stuiver-kept-….db` staat en zet dat terug.

Start Stuiver niet zomaar op een map `data` uit de back-up van je server: het bestand
`stuiver.db` daarin kan verouderd zijn. Volg de stappen hierboven met
`data/backup/stuiver.db`. Heb je Stuiver al gestart, gebruik dan het bestand
`stuiver-kept-….db` dat daarbij in `data/backup` is gekomen: dat is de goede kopie.

Zegt het commando dat de installatie niet leeg is, dan is er niets veranderd: begin opnieuw
bij stap 2.

## Exporteren

Onder **Instellingen > Exporteren en back-up** download je per jaar de aangemaakte facturen
en de kosten als csv-bestand, geschikt voor een Nederlandse spreadsheet. De zip bevat die
bestanden, het journaal, de pdf's van de facturen (ook eerdere versies) en je bonnen. Een
export is geen back-up: je kunt hem niet terugzetten.

## Wachtwoord vergeten

```bash
docker exec -it stuiver node scripts/reset-password.js
```

Het commando vraagt om een nieuw wachtwoord en logt alle apparaten uit. Je administratie
blijft bewaard.

## Ontwikkelen

Je hebt Node.js 26 of nieuwer nodig.

```bash
git clone https://github.com/m-ers/stuiver.git
cd stuiver
npm install
npm run dev
```

| Commando           | Wat het doet                           |
| ------------------ | -------------------------------------- |
| `npm test`         | Rekentests en tests van de server      |
| `npm run test:e2e` | Bouwt de app en loopt de schermen door |
| `npm run check`    | Controleert de code op typefouten      |
| `npm run format`   | Zet de code in de afgesproken opmaak   |

Zelf de image bouwen kan met `docker build -t stuiver .`. Zonder Docker: `npm ci`,
`npm run build` en dan
`DATA_DIR=./data ORIGIN=http://localhost:3000 BODY_SIZE_LIMIT=12M node build`.

De techniek: SvelteKit, TypeScript en SQLite, zonder diensten van buiten. Het versienummer
onder Instellingen komt uit git.

## Meedoen

Wat er op de planning staat, lees je in [ROADMAP.md](ROADMAP.md).

Een beveiligingsprobleem meld je niet in een issue, maar zoals in [SECURITY.md](SECURITY.md)
staat. Een andere fout gevonden of een idee? Maak een
[issue](https://github.com/m-ers/stuiver/issues) aan.
Zet er nooit je eigen administratie of back-up in. Voor een wijziging is een pull request
welkom; de teksten op het scherm staan in `src/lib/i18n/nl.ts`.

## Licentie

[MIT](LICENSE). Het lettertype Figtree valt onder de
[SIL Open Font License](licenses/Figtree-OFL.txt), de pictogrammen van Lucide onder de
[ISC-licentie](licenses/Lucide-ISC.txt).
