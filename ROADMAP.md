# Wat er nog komt

Plannen, geen beloftes: de volgorde en de inhoud kunnen veranderen. Heb je een idee, maak dan een
[issue](https://github.com/m-ers/stuiver/issues) aan.

## Gepland

### Inloggen met elke OIDC-provider

Nu kun je naast je wachtwoord inloggen met [Pocket ID](README.md#inloggen-met-pocket-id). Dat moet
ook kunnen met andere OpenID Connect-providers, zoals Authentik, Authelia en Keycloak. De basis
daarvoor is er al; nog te doen:

- zelf kiezen welke naam er op de inlogknop staat, in plaats van altijd "Pocket ID";
- een algemene callback-URL, waarbij de huidige blijft werken voor wie Pocket ID al gebruikt;
- providers die hun adressen over meerdere domeinen verdelen;
- testen met echte installaties, en per provider beschrijven hoe je hem instelt.

Het blijft zo dat alleen het ene account uit `OIDC_SUBJECT` binnenkomt, en dat je wachtwoord altijd
werkt.
