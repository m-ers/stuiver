import type { TaxRules } from './types.ts';

const BELASTINGDIENST = 'https://www.belastingdienst.nl/wps/wcm/connect';
const READ = '2026-12-23';

/**
 * The tax figures of 2026, each read on the page of the Belastingdienst named with it,
 * except those of depreciation: see there.
 */
export const rules2026: TaxRules = {
	year: 2026,
	status: 'final',
	vatRates: { high: 21, low: 9 },
	korTurnoverLimit: 2_000_000,
	vatCorrectionLimit: 100_000,
	profit: {
		smeExemptionBasisPoints: 1270,
		selfEmployedDeduction: 120_000,
		hoursCriterion: 1225
	},
	// To be checked at the source: the two figures of depreciation were found through a
	// search engine; the pages under `sources.depreciation` have not been read themselves.
	depreciation: { threshold: 45_000, maxRateBasisPoints: 2000 },
	// To be checked at the source: found through a search engine; the page of the
	// Belastingdienst on invoice requirements has not been read itself.
	simplifiedInvoiceLimit: 10_000,
	sources: {
		depreciation: [
			{
				title: 'Belastingdienst, Hoe berekent u het bedrag van de afschrijving',
				url: `${BELASTINGDIENST}/bldcontentnl/belastingdienst/zakelijk/winst/inkomstenbelasting/inkomstenbelasting_voor_ondernemers/afschrijving/hoe_berekent_u_het_bedrag_van_de_afschrijving`
			},
			{
				title: 'Ondernemersplein, Afschrijven',
				url: 'https://ondernemersplein.overheid.nl/geldzaken-en-belastingen/aftrekposten-en-fiscale-regelingen/afschrijven/'
			}
		],
		vatRates: {
			title: 'Belastingdienst, Tarieven en vrijstellingen',
			url: `${BELASTINGDIENST}/bldcontentnl/belastingdienst/zakelijk/btw/tarieven_en_vrijstellingen/tarieven_en_vrijstellingen`,
			read: READ,
			quote:
				'Het algemene btw-tarief is 21%. Voor sommige goederen en diensten geldt het lage tarief van 9%, het 0%-tarief of een vrijstelling.'
		},
		korTurnoverLimit: {
			title: 'Belastingdienst, Voorwaarden voor deelname aan de kleineondernemersregeling (KOR)',
			url: `${BELASTINGDIENST}/nl/btw/content/kor-voorwaarden`,
			read: READ,
			quote: 'Per kalenderjaar hebt u een omzet van maximaal € 20.000.'
		},
		vatCorrectionLimit: {
			title: 'Belastingdienst, Btw-aangifte corrigeren',
			url: `${BELASTINGDIENST}/bldcontentnl/belastingdienst/zakelijk/btw/btw_aangifte_doen_en_betalen/aangifte_corrigeren/aangifte_corrigeren`,
			read: READ,
			quote:
				'Hebt u bij uw btw-aangifte een bedrag van maximaal €1000 te veel of te weinig ingevuld? Dan geeft u dat bedrag op in uw eerstvolgende btw-aangifte.'
		},
		profit: {
			smeExemptionBasisPoints: {
				title: 'Belastingdienst, Mkb-winstvrijstelling 2026',
				url: `${BELASTINGDIENST}/bldcontentnl/belastingdienst/zakelijk/winst/inkomstenbelasting/veranderingen-inkomstenbelasting-2026/mkb-winstvrijstelling-2026`,
				read: READ,
				quote:
					'In 2026 is de mkb-winstvrijstelling 12,7% van de winst, nadat u deze hebt verminderd met de ondernemersaftrek.'
			},
			selfEmployedDeduction: {
				title: 'Belastingdienst, Zelfstandigenaftrek 2026',
				url: `${BELASTINGDIENST}/bldcontentnl/belastingdienst/zakelijk/winst/inkomstenbelasting/veranderingen-inkomstenbelasting-2026/ondernemersaftrek-2026/zelfstandigenaftrek-2026`,
				read: READ,
				quote: 'Dan is de zelfstandigenaftrek in 2026 een bedrag van € 1.200.'
			},
			hoursCriterion: {
				title: 'Belastingdienst, Urencriterium',
				url: `${BELASTINGDIENST}/bldcontentnl/belastingdienst/zakelijk/winst/inkomstenbelasting/inkomstenbelasting_voor_ondernemers/voorwaarden_urencriterium`,
				read: READ,
				quote: 'U besteedt in het kalenderjaar minimaal 1.225 uren aan uw onderneming(en).'
			}
		}
	}
};
