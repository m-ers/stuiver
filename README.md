# Stuiver

Boekhouding voor kleine ondernemers: facturen, kosten en de btw-aangifte. Stuiver draait op
je eigen server, bewaart alles in één map en maakt geen verbinding met diensten van anderen.

> **In aanbouw.** Gebruik Stuiver nog niet voor je echte administratie. Nu werken de
> basis (inloggen, bedrijfsgegevens, btw-regeling), klanten, facturen met pdf, kosten met bon
> en de btw-aangifte per kwartaal. Het jaaroverzicht volgt nog.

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
in een back-up onvolledig zijn.

Terugzetten:

1. Stop Stuiver met `docker compose down`.
2. Zet de map `data` terug uit je back-up.
3. Verwijder `data/stuiver.db`, `data/stuiver.db-wal` en `data/stuiver.db-shm` als ze er
   staan, en kopieer `data/backup/stuiver.db` naar `data/stuiver.db`.
4. Start Stuiver met `docker compose up -d`.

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
