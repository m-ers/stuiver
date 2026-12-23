# Stuiver

Boekhouding voor kleine ondernemers: facturen, kosten en de btw-aangifte. Stuiver draait op
je eigen server, bewaart alles in één map en maakt geen verbinding met diensten van anderen.

> **In aanbouw.** Gebruik Stuiver nog niet voor je echte administratie. Nu werken de
> basis (inloggen, bedrijfsgegevens, btw-regeling), klanten, facturen met pdf, kosten met bon,
> de btw-aangifte en het inlezen van bankbestanden (CAMT.053, of csv van ING of Rabobank). Het
> jaaroverzicht volgt nog.

## Installeren

Je hebt Docker nodig. Zet [`compose.yaml`](compose.yaml) in een eigen map (of in Dockge) en
pas `ORIGIN` aan naar het adres waarop je Stuiver opent, bijvoorbeeld
`http://mijnserver:3000`. Start daarna:

```bash
docker compose up -d
```

Open het adres in je browser en maak je account aan.

Zet Stuiver niet open op internet. Wie een nieuwe installatie als eerste opent, stelt het
wachtwoord in. Gebruik het alleen binnen je eigen netwerk of via een VPN zoals Tailscale.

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

Stuiver zet in `data/backup/stuiver.db` een complete kopie van de database klaar: elk
kwartier als er iets is veranderd, en bij het stoppen. Gebruik bij het terugzetten die
kopie. Het bestand `data/stuiver.db` zelf verandert terwijl Stuiver draait en kan daardoor
in een back-up onvolledig zijn. Staat er in `data/backup` al een kopie van een andere
administratie, dan overschrijft Stuiver die niet, maar bewaart hem als
`stuiver-kept-<datum>.db`. Ook terugzetten doet dat met de kopie die er al staat.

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

Start Stuiver niet zomaar op een map `data` uit de back-up van je server. Het bestand
`stuiver.db` daarin kan verouderd zijn en overschrijft dan de goede kopie in `data/backup`.
Volg de stappen hierboven met `data/backup/stuiver.db`.

Zegt het commando dat de installatie niet leeg is, dan is er niets veranderd: begin opnieuw
bij stap 2.

## Exporteren

Onder **Instellingen > Exporteren en back-up** download je per jaar de aangemaakte facturen
en de kosten als csv-bestand, geschikt voor een Nederlandse spreadsheet. De zip bevat beide
bestanden met de pdf's van de facturen, ook de eerdere versies, en je bonnen. Een export is
geen back-up: je kunt hem niet terugzetten.

## Wachtwoord vergeten

```bash
docker exec -it stuiver node scripts/reset-password.js
```

Het commando vraagt om een nieuw wachtwoord en logt alle apparaten uit. Je administratie
blijft bewaard.

## Ontwikkelen

Je hebt Node.js 22.17 of nieuwer nodig.

```bash
npm install
```

```bash
npm run dev
```

| Commando           | Wat het doet                           |
| ------------------ | -------------------------------------- |
| `npm test`         | Rekentests en tests van de server      |
| `npm run test:e2e` | Bouwt de app en loopt de schermen door |
| `npm run check`    | Controleert de code op typefouten      |
| `npm run format`   | Zet de code in de afgesproken opmaak   |

Het versienummer onder Instellingen komt uit git: de laatste tag (`v0.1.0`), de commit en
de bouwdatum.

## Licentie

[MIT](LICENSE). Het lettertype Figtree valt onder de
[SIL Open Font License](licenses/Figtree-OFL.txt), de pictogrammen van Lucide onder de
[ISC-licentie](licenses/Lucide-ISC.txt).
