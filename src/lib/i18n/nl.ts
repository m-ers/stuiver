import { code, type Rich } from './rich.ts';

/**
 * Every text Stuiver shows, in Dutch. A text that holds a number or a name is a function.
 * To add a language: copy this file, translate the texts and add the copy to index.ts.
 */
export const nl = {
	/** How this language writes dates, numbers and lists (a BCP 47 language tag). */
	locale: 'nl-NL',

	save: 'Opslaan',

	error: {
		notFound: 'Pagina niet gevonden',
		failed: 'Er is iets misgegaan',
		failedHelp: 'Probeer het opnieuw. Blijft het misgaan, bekijk dan het logboek van de server.',
		toOverview: 'Terug naar overzicht'
	},

	menu: {
		skipToContent: 'Ga naar inhoud',
		home: 'Stuiver, naar het overzicht',
		label: 'Hoofdmenu',
		overview: 'Overzicht',
		settings: 'Instellingen'
	},

	overview: {
		title: 'Overzicht',
		greeting: {
			morning: (name: string) => `Goedemorgen, ${name}`,
			afternoon: (name: string) => `Goedemiddag, ${name}`,
			evening: (name: string) => `Goedenavond, ${name}`
		},
		companyIncomplete: 'Je bedrijfsgegevens zijn nog niet compleet.',
		completeCompany: 'Bedrijfsgegevens invullen',
		nothingYet: 'Nog geen facturen of kosten.'
	},

	originCheck: {
		title: 'Inloggen werkt niet via dit adres',
		explanation: (configured: string, actual: string): Rich => [
			'Stuiver is ingesteld op ',
			code(configured),
			', maar je gebruikt ',
			code(actual),
			'. Pas ',
			code('ORIGIN'),
			' aan in ',
			code('compose.yaml'),
			' en start Stuiver opnieuw.'
		]
	},

	login: {
		title: 'Inloggen',
		password: 'Wachtwoord',
		submit: 'Inloggen',
		forgotPassword: 'Wachtwoord vergeten?',
		resetHelp: 'Voer dit commando uit op de server en kies een nieuw wachtwoord.',
		wrongPassword: 'Onjuist wachtwoord.',
		tooManyAttempts: (wait: string) => `Te veel inlogpogingen. ${wait}`
	},

	tryAgainIn: {
		seconds: (n: number) => `Probeer het over ${n} ${n === 1 ? 'seconde' : 'seconden'} opnieuw.`,
		minutes: (n: number) => `Probeer het over ${n} ${n === 1 ? 'minuut' : 'minuten'} opnieuw.`
	},

	welcome: {
		createAccount: 'Account aanmaken',
		setPassword: 'Wachtwoord instellen',
		name: 'Naam',
		password: 'Wachtwoord',
		repeatPassword: 'Wachtwoord herhalen'
	},

	password: {
		lengthHint: 'Minimaal 10 tekens.',
		tooShort: (min: number) => `Het wachtwoord moet minimaal ${min} tekens bevatten.`,
		tooLong: (max: number) => `Het wachtwoord mag maximaal ${max} tekens bevatten.`,
		mismatch: 'De wachtwoorden komen niet overeen.'
	},

	settings: {
		title: 'Instellingen',
		company: 'Bedrijfsgegevens',
		change: 'Wijzigen',
		companyEmpty: 'Nog niet ingevuld.',
		completeCompany: 'Bedrijfsgegevens invullen',
		companyIncomplete: (missing: string) => `Nog niet compleet. Ontbreekt: ${missing}.`,
		companyName: 'Bedrijfsnaam',
		address: 'Adres',
		kvk: 'KvK-nummer',
		vatScheme: 'Btw-regeling',
		vatId: 'Btw-id',
		iban: 'IBAN',
		accountHolder: (name: string) => `t.n.v. ${name}`,
		paymentTerm: 'Betalingstermijn',
		days: (n: number) => (n === 1 ? '1 dag' : `${n} dagen`),
		email: 'E-mailadres',
		phone: 'Telefoonnummer',
		name: 'Naam',
		changePassword: 'Wachtwoord wijzigen',
		logout: 'Uitloggen',
		built: (date: string) => `Gebouwd op ${date}`,
		builtFromCommit: (commit: string, date: string) => `Commit ${commit}, gebouwd op ${date}`
	},

	account: {
		title: 'Naam wijzigen',
		saved: 'Naam gewijzigd.',
		name: 'Naam',
		nameMissing: 'Vul je naam in.'
	},

	changePassword: {
		title: 'Wachtwoord wijzigen',
		changed: 'Wachtwoord gewijzigd. Je bent op andere apparaten uitgelogd.',
		current: 'Huidig wachtwoord',
		next: 'Nieuw wachtwoord',
		repeat: 'Nieuw wachtwoord herhalen',
		wrongCurrent: 'Het huidige wachtwoord is onjuist.',
		tooManyAttempts: (wait: string) => `Te veel pogingen. ${wait}`
	},

	company: {
		title: 'Bedrijfsgegevens',
		saved: 'Bedrijfsgegevens opgeslagen.',
		checkFields: 'Controleer de gemarkeerde velden.',
		business: 'Bedrijf',
		name: 'Bedrijfsnaam',
		address: 'Straat en huisnummer',
		postcode: 'Postcode',
		city: 'Plaats',
		kvk: 'KvK-nummer',
		vat: 'Btw',
		vatScheme: 'Btw-regeling',
		vatId: 'Btw-identificatienummer',
		vatIdHint: 'Bijvoorbeeld NL001234567B01.',
		vatIdHintOptional: 'Niet verplicht. Bijvoorbeeld NL001234567B01.',
		bank: 'Bankgegevens',
		iban: 'IBAN',
		accountHolder: 'Tenaamstelling',
		invoices: 'Facturen',
		paymentTermDays: 'Betalingstermijn (dagen)',
		contact: 'Contactgegevens',
		email: 'E-mailadres',
		phone: 'Telefoonnummer',
		nameMissing: 'Vul een bedrijfsnaam in.',
		vatSchemeMissing: 'Kies een btw-regeling.',
		/** How a detail is named in the sentence that lists what is still missing. */
		missing: {
			name: 'bedrijfsnaam',
			address: 'adres',
			postcode: 'postcode',
			city: 'plaats',
			kvk: 'KvK-nummer',
			vatId: 'btw-identificatienummer',
			iban: 'IBAN'
		}
	},

	vatSchemes: {
		standard: {
			label: 'Btw-plichtig',
			description: 'Je berekent btw en doet btw-aangifte.'
		},
		kor: {
			label: 'Kleineondernemersregeling (KOR)',
			description: 'Je berekent geen btw en doet geen btw-aangifte.'
		},
		exempt: {
			label: 'Vrijgesteld van btw',
			description:
				'Je levert alleen vrijgestelde goederen of diensten, bijvoorbeeld zorg, onderwijs of verzekeringen.'
		}
	},

	/** What to change when something typed into a form cannot be used. */
	invalid: {
		tooLong: (max: number) => `Gebruik maximaal ${max} tekens.`,
		kvk: 'Een KvK-nummer bestaat uit 8 cijfers.',
		vatId: 'Ongeldig btw-identificatienummer. Gebruik het formaat NL001234567B01.',
		iban: 'Ongeldig IBAN.',
		postcode: 'Ongeldige postcode. Gebruik het formaat 1234 AB.',
		email: 'Ongeldig e-mailadres.',
		days: (min: number, max: number) => `Vul een aantal dagen in van ${min} tot en met ${max}.`
	}
};
