import { code, type Rich } from './rich.ts';

/**
 * Every text Stuiver shows, in Dutch. A text that holds a number or a name is a function.
 * To add a language: copy this file, translate the texts and add the copy to index.ts.
 */
export const nl = {
	/** How this language writes dates, numbers and lists (a BCP 47 language tag). */
	locale: 'nl-NL',

	save: 'Opslaan',
	cancel: 'Annuleren',
	/** Behind the label of a field that may stay empty. */
	optional: '(optioneel)',
	/** Saving got no answer. What was typed is still on the screen. */
	notSent: 'Opslaan is niet gelukt. Controleer uw verbinding en probeer het opnieuw.',
	/** On the button that sends the same photo once more. */
	tryAgain: 'Opnieuw proberen',
	/** Asked before a form that was filled in is left without saving. */
	leave: {
		title: 'Weggaan zonder opslaan?',
		lost: 'Wat u hebt ingevuld, gaat dan verloren.',
		stay: 'Verder invullen',
		confirm: 'Ja, weggaan'
	},
	/** The button in a field for an amount that turns it from plus to minus and back. */
	plusOrMinus: 'Plus of min',
	dates: {
		/** How a date is typed: day, month, year. */
		placeholder: 'dd-mm-jjjj',
		openCalendar: 'Kalender',
		previousMonth: 'Vorige maand',
		nextMonth: 'Volgende maand'
	},

	error: {
		notFound: 'Pagina niet gevonden',
		failed: 'Er is iets misgegaan',
		failedHelp: 'Probeer het opnieuw. Blijft het misgaan, bekijk dan het logboek van de server.',
		toOverview: 'Terug naar overzicht'
	},

	/** Why the server cannot store something, as the end of a sentence. */
	disk: {
		full: 'de schijf van de server is vol',
		readonly: 'Stuiver kan niet schrijven in de map data',
		broken: 'de schijf van de server geeft fouten',
		unknown: 'zie het logboek van de server'
	},

	menu: {
		skipToContent: 'Ga naar inhoud',
		home: 'Stuiver, naar het overzicht',
		label: 'Hoofdmenu',
		overview: 'Overzicht',
		invoices: 'Facturen',
		costs: 'Kosten',
		bank: 'Bank',
		vat: 'Btw',
		year: 'Jaaroverzicht',
		clients: 'Contacten',
		settings: 'Instellingen'
	},

	/** What every list that can be searched and sorted has. */
	list: {
		period: 'Periode',
		allPeriods: 'Alle perioden',
		wholeYear: (year: number) => `Heel ${year}`,
		quarterShort: (n: number) => `${n}e kw.`,
		months: 'jan feb mrt apr mei jun jul aug sep okt nov dec',
		previousYear: 'Vorig jaar',
		nextYear: 'Volgend jaar',
		net: 'Zonder btw',
		gross: 'Met btw',
		sortBy: 'Sorteer op',
		sortUsual: 'Nieuwste eerst',
		sortOn: (column: string) => `Sorteer op ${column.toLowerCase()}`,
		ascending: 'oplopend',
		descending: 'aflopend'
	},

	ledger: {
		/** The accounts of the bookkeeping. Costs are named after their category. */
		accounts: {
			bank: 'Zakelijke rekening',
			transit: 'Overboekingen onderweg',
			private: 'Privé',
			opening: 'Beginsaldo',
			payable: 'Crediteuren',
			'received-in-advance': 'Vooruit gefactureerd',
			'to-be-credited': 'Nog te crediteren',
			'vat-settled': 'Betaalde btw',
			receivable: 'Debiteuren',
			'fixed-assets': 'Bedrijfsmiddelen',
			depreciation: 'Afschrijvingen',
			'vat-input': 'Voorbelasting',
			'vat-sales-high': 'Af te dragen btw hoog tarief',
			'vat-sales-low': 'Af te dragen btw laag tarief',
			'vat-reverse-charge': 'Af te dragen verlegde btw',
			'revenue-high': 'Omzet hoog tarief',
			'revenue-low': 'Omzet laag tarief',
			'revenue-zero': 'Omzet 0%',
			'revenue-reversed': 'Omzet btw verlegd',
			'revenue-untaxed': 'Omzet zonder btw'
		}
	},

	bank: {
		title: 'Bank',
		import: 'Bestand inlezen',
		reading: 'Inlezen…',
		drop: 'Laat los om in te lezen',
		formats: 'CAMT.053 (xml), of csv van ING of Rabobank.',
		read: 'Inlezen',
		none: 'Nog niets ingelezen. Download bij uw bank de af- en bijschrijvingen en lees ze hier in.',
		show: 'Toon',
		open: (count: number) => `Te verwerken (${count})`,
		done: 'Verwerkt',
		nothingOpen: 'Alles is verwerkt.',
		nothingDone: 'Nog niets verwerkt.',
		columns: { date: 'Datum', name: 'Naam en omschrijving', state: 'Status', amount: 'Bedrag' },
		noName: 'Onbekend',
		suggestion: {
			invoice: (number: string) => `Past bij factuur ${number}`,
			invoices: (numbers: string) => `Past bij facturen ${numbers}`,
			cost: (supplier: string) => `Past bij kosten van ${supplier}`,
			vat: (period: string) => `Past bij de btw over ${period}`,
			transfer: 'Past bij een overboeking tussen uw rekeningen'
		},
		check: (count: number) => `${count} voorstellen controleren`,
		checkTitle: 'Voorstellen vastleggen',
		checkExplained: 'Haal het vinkje weg bij wat niet klopt.',
		noneToCheck: 'Er zijn geen voorstellen meer.',
		columnProposal: 'Voorstel',
		bookTicked: (count: number) => `Vastleggen (${count})`,
		tickOne: 'Vink minstens één regel aan.',
		confirmed: (count: number) =>
			count === 1 ? '1 regel is verwerkt.' : `${count} regels zijn verwerkt.`,
		refused: (lines: string) => `Niet verwerkt, want er is intussen iets gewijzigd: ${lines}.`,
		imported: (added: number) =>
			added === 1 ? '1 regel ingelezen.' : `${added} regels ingelezen.`,
		alreadyKnown: (known: number) =>
			known === 1 ? '1 regel stond er al.' : `${known} regels stonden er al.`,
		otherSkipped: (count: number) =>
			count === 1
				? '1 regel van een andere rekening is overgeslagen.'
				: `${count} regels van een andere rekening zijn overgeslagen.`,
		transfersFound: (count: number) =>
			count === 1
				? '1 overboeking tussen uw eigen rekeningen is herkend.'
				: `${count} overboekingen tussen uw eigen rekeningen zijn herkend.`,
		invalid: {
			missing: 'Kies een bestand.',
			'unknown-format':
				'Dit bestand wordt niet herkend. Kies CAMT.053, of csv van ING of Rabobank.',
			zip: 'Dit is een zip-bestand. Pak het eerst uit en kies de xml-bestanden.',
			'too-large': 'Dit bestand is te groot. Download een kortere periode.',
			'too-many-lines': 'Dit bestand heeft te veel regels. Download een kortere periode.',
			currency: 'Alleen rekeningen in euro worden ondersteund.',
			broken: 'Dit bestand is beschadigd of onvolledig. Download het opnieuw.',
			'none-business': 'Er is niets ingelezen.',
			empty: 'Er staan geen geboekte regels in dit bestand.'
		},
		inFile: (file: string, message: string) => `${file}: ${message}`,
		account: 'Uw rekening',
		accounts: 'Rekeningen',
		balance: 'Saldo',
		differs: 'Verschil met de bank',
		addAccount: 'Rekening toevoegen',
		accountName: 'Naam',
		accountNameHint: 'Bijvoorbeeld Spaarrekening btw.',
		iban: 'IBAN',
		unknownTitle: 'Onbekende rekening',
		unknownQuestion: (iban: string) => `Is ${iban} een zakelijke rekening van u?`,
		unknownSeveral: 'Welke rekeningen zijn zakelijke rekeningen van u?',
		unknownPrivate: 'Lees geen privérekening in.',
		isBusiness: (iban: string) => `${iban} is zakelijk`,
		yesBusiness: 'Ja, zakelijk',
		noBusiness: 'Nee, niet inlezen',
		readChosen: 'Inlezen',
		accountExists: 'Deze rekening is er al.',
		total: 'Totaal',
		onTheWay: 'Onderweg tussen uw rekeningen',
		bankSays: (date: string, amount: string) => `Volgens de bank op ${date}: ${amount}`,
		stuiverThen: (amount: string) => `Stuiver op die dag: ${amount}`,
		removeAccount: 'Rekening verwijderen',
		removeAccountQuestion: (name: string) =>
			`Weet u zeker dat u ${name} wilt verwijderen? Overboekingen met deze rekening moet u daarna opnieuw verwerken.`,
		removeAccountConfirm: 'Ja, verwijderen',
		ownAccount: 'Eigen rekening',
		transfer: 'Overboeking tussen uw rekeningen',
		transferTo: (name: string) => `Overboeking naar ${name}`,
		transferFrom: (name: string) => `Overboeking van ${name}`,
		bookTransfer: 'Vastleggen',
		transferExplained: 'Een overboeking telt niet als omzet of kosten.',
		otherOwnAccount: 'Andere zakelijke rekening',
		newAccount: 'Nieuwe zakelijke rekening',
		addAndBook: 'Toevoegen en vastleggen',

		severalInvoices: 'Betaling van meerdere facturen',
		severalRefunds: 'Terugbetaling bij meerdere facturen',
		together: (amount: string) => `Samen ${amount}.`,
		bookParts: 'Zo vastleggen',
		splitDifferently: 'Anders verdelen',
		split: 'Over meerdere facturen verdelen',
		splitTitle: 'Verdelen over facturen',
		splitExplained: 'Vink de facturen aan en controleer de bedragen.',
		partAmount: 'Bedrag',
		partAmountLabel: (number: string) => `Bedrag voor factuur ${number}`,
		left: (amount: string) => `Nog te verdelen: ${amount}`,
		tooMuch: (amount: string) => `Te veel verdeeld: ${amount}`,
		book: 'Vastleggen',
		partsMissing: 'Vink een factuur aan en vul bij elke aangevinkte factuur een bedrag in.',
		doesNotAddUp: (amount: string) => `De bedragen moeten samen ${amount} zijn, zoals op de bank.`,
		moreThanOpenTitle: 'Meer dan er open staat',
		moreThanOpen: (number: string, open: string, amount: string) =>
			`Op factuur ${number} staat ${open} open. U wilt ${amount} vastleggen.`,
		moreThanOpenAfter: (amount: string) => `Dan moet u ${amount} terugbetalen aan uw klant.`,
		bookAnyway: 'Toch vastleggen',

		balanceStuiver: 'Saldo volgens Stuiver',
		balanceBank: (date: string) => `Saldo volgens de bank op ${date}`,
		balanceThen: 'Stuiver op die dag',
		opening: 'Beginsaldo',
		setOpening: 'Beginsaldo invullen',
		openingExplained:
			'Vul het saldo van deze rekening in zoals het aan het einde van een dag was. Dan klopt het saldo in Stuiver met dat van uw bank.',
		openingDate: 'Aan het einde van',
		openingAmount: 'Saldo',
		openingNegative: 'Een negatief saldo begint met een min-teken.',
		ibanFirst: 'Vul eerst uw IBAN in',
		openingSuggested: 'Ingevuld uit uw bankbestand.',
		removeOpening: 'Beginsaldo weghalen',

		files: 'Ingelezen bestanden',
		fileLine: (lines: number, from: string, to: string) =>
			`${lines === 1 ? '1 regel' : `${lines} regels`}, ${from} t/m ${to}`,
		removeFile: (name: string) => `${name} verwijderen`,
		removeFileTitle: 'Bestand verwijderen',
		removeFileQuestion: (name: string) =>
			`Weet u zeker dat u ${name} wilt verwijderen? De regels uit dit bestand worden ook verwijderd, behalve regels die ook in een ander bestand staan.`,
		removeFileConfirm: 'Ja, verwijderen',
		fileInUse: 'Maak eerst de verwerkte regels ongedaan.',

		line: 'Bankregel',
		received: 'Bijschrijving',
		paid: 'Afschrijving',
		counterIban: 'Tegenrekening',
		description: 'Omschrijving',
		whatIsIt: 'Wat is dit?',
		reasons: { number: 'factuurnummer', amount: 'bedrag', name: 'naam' },
		matchOn: (reasons: string) => `Komt overeen op ${reasons}.`,
		invoicePayment: 'Betaling van een factuur',
		clientRefund: 'Terugbetaling aan een klant',
		openInvoice: (amount: string) => `Open: ${amount}`,
		owedInvoice: (amount: string) => `Terug te betalen: ${amount}`,
		recordedPayment: (date: string) => `Al vastgelegd op ${date}`,
		bookPayment: 'Betaling vastleggen',
		bookRefund: 'Terugbetaling vastleggen',
		linkRecorded: 'Koppelen',
		otherInvoice: 'Andere factuur',
		chooseInvoice: 'Kies een factuur',
		existingCost: 'Betaling van ingevoerde kosten',
		existingCredit: 'Ingevoerde terugbetaling van kosten',
		otherCosts: (count: number) => `Andere kosten met dit bedrag (${count})`,
		newCost: 'Nieuwe kosten',
		supplierRefund: 'Terugbetaling van een leverancier',
		linkCost: 'Koppelen',
		vatPaid: 'Btw betaald aan de Belastingdienst',
		vatReceived: 'Btw ontvangen van de Belastingdienst',
		withdrawal: 'Privéopname',
		deposit: 'Privéstorting',
		ignore: 'Negeren',
		ignoreExplained: 'Bij negeren wordt er niets geboekt.',
		undo: 'Ongedaan maken',
		undoQuestion: 'Weet u zeker dat u dit ongedaan wilt maken?',
		undoRemovesPayment: 'De betaling bij de factuur wordt ook verwijderd.',
		undoRemovesPayments: 'De betalingen bij de facturen worden ook verwijderd.',
		undoKeepsEarlier: 'Betalingen die u al eerder had vastgelegd, blijven staan.',
		undoRemovesCost: 'De kosten die met deze regel zijn aangemaakt, worden ook verwijderd.',
		undoConfirm: 'Ja, ongedaan maken',
		booked: {
			payment: (number: string, client: string) => `Betaling van factuur ${number}, ${client}`,
			refund: (number: string, client: string) => `Terugbetaling bij factuur ${number}, ${client}`,
			payments: (numbers: string) => `Betaling van facturen ${numbers}`,
			refunds: (numbers: string) => `Terugbetaling bij facturen ${numbers}`,
			cost: (supplier: string) => `Kosten van ${supplier}`,
			vat: (period: string) => `Btw over ${period}`,
			ignore: 'Genegeerd'
		},
		view: 'Bekijken',
		saved: 'De regel is verwerkt.',
		leftToDo: (count: number) => `Nog ${count} te verwerken.`,
		undone: 'Ongedaan gemaakt.',
		changedMeanwhile: 'Deze regel is intussen gewijzigd. Er is niets opgeslagen.',
		notPossible: 'Dit kan niet meer. Controleer de factuur of de kosten.',
		amountDiffers: (amount: string) => `Het bedrag moet ${amount} zijn, zoals op de bank.`,
		paidByBank: (date: string) => `Betaald via de bank op ${date}`,
		costChangeUnlinks:
			'Deze kosten zijn gekoppeld aan de bank. Wijzigt u het bedrag of Betaald met, dan vervalt die koppeling.'
	},

	overview: {
		title: 'Overzicht',
		greeting: {
			morning: (name: string) => `Goedemorgen, ${name}`,
			afternoon: (name: string) => `Goedemiddag, ${name}`,
			evening: (name: string) => `Goedenavond, ${name}`
		},
		companyIncomplete: 'Uw bedrijfsgegevens zijn nog niet compleet.',
		completeCompany: 'Bedrijfsgegevens invullen',
		nothingYet: 'Nog geen facturen of kosten.',
		addReceipt: 'Bon toevoegen',
		period: 'Periode',
		lengths: { year: 'Jaar', quarter: 'Kwartaal', month: 'Maand' },
		previousPeriod: 'Vorige periode',
		nextPeriod: 'Volgende periode',
		withoutVat: 'Zonder de btw die u terugvraagt.',
		toCorrect: (period: string) =>
			`De aangifte over ${period} is na het indienen gewijzigd. Corrigeer die.`,
		daysLeft: (days: number) =>
			days === 0 ? 'vandaag' : days === 1 ? 'nog 1 dag' : `nog ${days} dagen`,
		outstanding: 'Openstaand',
		late: 'Te laat',
		turnover: 'Omzet',
		costs: 'Kosten',
		profit: 'Winst',
		loss: 'Verlies',
		month: 'Maand',
		monthAmounts: (month: string, turnover: string, costs: string) =>
			`${month}: omzet ${turnover}, kosten ${costs}`,
		yearLink: 'Jaaroverzicht',
		nextReturn: 'Volgende btw-aangifte',
		vatToPay: 'Btw betalen',
		vatToCome: 'Btw-teruggaaf',
		toPaySoFar: 'Te betalen tot nu toe',
		toReceiveSoFar: 'Terug te vragen tot nu toe',
		openInvoices: 'Openstaande facturen',
		noOpenInvoices: 'Geen openstaande facturen.',
		allInvoices: 'Alle facturen',
		todo: 'Nog te doen',
		nothingToDo: 'U bent helemaal bij.',
		bankLines: (count: number) =>
			count === 1 ? '1 bankregel te verwerken' : `${count} bankregels te verwerken`,
		invoiceDrafts: (count: number) =>
			count === 1 ? '1 conceptfactuur' : `${count} conceptfacturen`,
		draftSend: 'Nog niet aangemaakt'
	},

	year: {
		title: (year: number) => `Jaaroverzicht ${year}`,
		years: 'Jaar',
		journal: 'Journaal',
		incomplete:
			'Btw-betalingen en privé-opnamen tellen mee als u ze bij Bank hebt ingelezen. Zonder beginsaldo is dit niet uw echte banksaldo.',
		profitAndLoss: 'Winst-en-verliesrekening',
		turnover: 'Omzet',
		turnoverTotal: 'Totaal omzet',
		costs: 'Kosten',
		costsTotal: 'Totaal kosten',
		noTurnover: 'Geen omzet.',
		noCosts: 'Geen kosten.',
		profit: 'Winst',
		loss: 'Verlies',
		balanceSoFar: 'Balans tot nu toe',
		balanceOn: (year: number) => `Balans op 31 december ${year}`,
		assets: 'Bezittingen',
		equityAndLiabilities: 'Eigen vermogen en schulden',
		bankBooked: 'Geboekt op zakelijke rekening',
		privatePutIn: 'Privé gestort min opgenomen',
		openingBalance: 'Correctie tot beginsaldo',
		vatToPay: 'Btw te betalen',
		vatToReceive: 'Btw te ontvangen',
		earlierResult: 'Resultaat eerdere jaren',
		result: (year: number) => `Resultaat ${year}`,
		equity: 'Eigen vermogen',
		liabilities: 'Schulden',
		total: 'Totaal'
	},

	journal: {
		title: (year: number) => `Journaal ${year}`,
		download: 'Csv downloaden',
		fileName: (year: number) => `Stuiver journaal ${year}.csv`,
		none: 'Geen boekingen.',
		date: 'Datum',
		description: 'Omschrijving',
		amount: 'Bedrag',
		account: 'Rekening',
		debit: 'Debet',
		credit: 'Credit',
		types: {
			invoice: 'Verkoop',
			payment: 'Betaling',
			cost: 'Kosten',
			'cost-payment': 'Betaling',
			depreciation: 'Afschrijving',
			bank: 'Bank',
			opening: 'Beginsaldo'
		},
		csv: {
			booking: 'Boeking',
			date: 'Datum',
			type: 'Soort',
			reference: 'Kenmerk',
			party: 'Relatie',
			account: 'Rekening',
			debit: 'Debet',
			credit: 'Credit'
		}
	},

	originCheck: {
		title: 'Inloggen werkt niet via dit adres',
		explanation: (configured: string, actual: string): Rich => [
			'Stuiver is ingesteld op ',
			code(configured),
			', maar u gebruikt ',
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
		tooManyAttempts: (wait: string) => `Te veel inlogpogingen. ${wait}`,
		notStored: (reason: string) => `Inloggen lukt niet: ${reason}.`,
		withPocketId: 'Inloggen met Pocket ID',
		pocketIdProblems: {
			refused: 'Dit Pocket ID-account heeft geen toegang. Meer informatie staat in het logboek.',
			failed: 'Inloggen met Pocket ID is niet gelukt. Probeer het opnieuw.',
			unavailable: 'Pocket ID is niet bereikbaar. Log in met uw wachtwoord.'
		}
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
		perPeriod: {
			month: 'aangifte per maand',
			quarter: 'aangifte per kwartaal',
			year: 'aangifte per jaar'
		},
		groups: { business: 'Uw bedrijf', invoices: 'Facturen', data: 'Gegevens', app: 'Stuiver' },
		notFilledIn: 'Nog niet ingevuld',
		none: 'Geen',
		payment: 'Betaalgegevens',
		bankAccounts: 'Bankrekeningen',
		accounts: (n: number) => (n === 0 ? 'Geen' : n === 1 ? '1 rekening' : `${n} rekeningen`),
		password: 'Wachtwoord',
		change: 'Wijzigen',
		companyEmpty: 'Nog niet ingevuld.',
		completeCompany: 'Bedrijfsgegevens invullen',
		companyIncomplete: (missing: string) => `Nog niet compleet. Ontbreekt: ${missing}.`,
		companyName: 'Bedrijfsnaam',
		address: 'Adres',
		kvk: 'KvK-nummer',
		vatScheme: 'Btw-regeling',
		vatSchemeFrom: (date: string, scheme: string) => `Vanaf ${date}: ${scheme}`,
		vatId: 'Btw-id',
		iban: 'IBAN',
		accountHolder: (name: string) => `t.n.v. ${name}`,
		paymentTerm: 'Betalingstermijn',
		days: (n: number) => (n === 1 ? '1 dag' : `${n} dagen`),
		email: 'E-mailadres',
		phone: 'Telefoonnummer',
		name: 'Naam',
		nextInvoiceNumber: 'Volgend factuurnummer',
		changePassword: 'Wachtwoord wijzigen',
		data: 'Exporteren en back-up',
		logout: 'Uitloggen',
		built: (date: string) => `Gebouwd op ${date}`,
		builtFromCommit: (commit: string, date: string) => `Commit ${commit}, gebouwd op ${date}`
	},

	/** Taking the bookkeeping elsewhere, and the backup. */
	dataExport: {
		title: 'Exporteren en back-up',
		heading: 'Exporteren',
		year: 'Jaar',
		nothing: 'Nog niets te exporteren.',
		explanation:
			'Aangemaakte facturen en kosten van één jaar. De csv-bestanden openen in Excel en andere spreadsheets.',
		invoicesCsv: 'Facturen (csv)',
		costsCsv: 'Kosten (csv)',
		everything: 'Alles met pdf’s en bonnen (zip)',
		backup: 'Back-up',
		backupExplanation: 'De hele administratie in één bestand, om te bewaren of te verhuizen.',
		backupWarning:
			'Niet versleuteld. Goede back-ups, ook buitenshuis, zijn uw eigen verantwoordelijkheid.',
		restoreExplanation: 'Terugzetten gaat op de server en alleen in een lege installatie.',
		download: 'Back-up downloaden',
		downloadFailed: (reason: string) => `Downloaden van de back-up lukt niet: ${reason}.`,
		/** The copy that Stuiver itself keeps ready in the data folder. */
		lastCopy: (moment: string) => `Laatste kopie voor de back-up van uw server: ${moment}.`,
		copyFailed: (reason: string) => `De kopie voor de back-up lukt niet: ${reason}.`,
		backupFileName: (moment: string) => `stuiver-back-up-${moment}.db`,
		zipFileName: (year: number) => `stuiver-${year}.zip`,
		fileNames: {
			invoices: (year: number) => `facturen-${year}.csv`,
			costs: (year: number) => `kosten-${year}.csv`,
			journal: (year: number) => `journaal-${year}.csv`
		},
		invoiceFolder: 'facturen',
		receiptFolder: 'bonnen',
		invoiceColumns: {
			number: 'Factuurnummer',
			kind: 'Soort',
			date: 'Factuurdatum',
			deliveryDate: 'Leverdatum',
			dueDate: 'Vervaldatum',
			client: 'Klant',
			clientVatId: 'Btw-id klant',
			reference: 'Referentie',
			baseHigh: 'Omzet hoog tarief',
			vatHigh: 'Btw hoog tarief',
			baseLow: 'Omzet laag tarief',
			vatLow: 'Btw laag tarief',
			baseZero: 'Omzet 0%',
			baseReversed: 'Omzet btw verlegd',
			baseNone: 'Omzet zonder btw',
			subtotal: 'Totaal exclusief btw',
			vat: 'Totaal btw',
			total: 'Totaal inclusief btw',
			paidOn: 'Betaald op',
			paidAmount: 'Betaald bedrag',
			related: 'Hoort bij factuur'
		},
		costColumns: {
			date: 'Datum',
			supplier: 'Leverancier',
			description: 'Omschrijving',
			category: 'Categorie',
			vatKind: 'Soort btw',
			total: 'Bedrag',
			base: 'Bedrag zonder btw',
			vat: 'Btw',
			deductibleVat: 'Aftrekbare btw',
			paidWith: 'Betaald met',
			usefulYears: 'Afschrijven in jaren',
			residualValue: 'Restwaarde',
			receipt: 'Bon',
			kind: 'Soort',
			invoiceNumber: 'Factuurnummer',
			dueDate: 'Vervaldatum',
			paidDate: 'Betaald op'
		},
		/** The kind of VAT of a cost, without the rate of a particular year. */
		vatKinds: {
			high: 'Hoog tarief',
			low: 'Laag tarief',
			mixed: 'Meerdere tarieven',
			none: 'Geen btw',
			reverse: 'Btw verlegd',
			eu: 'Buitenland, binnen de EU',
			'outside-eu': 'Buitenland, buiten de EU'
		}
	},

	account: {
		title: 'Naam wijzigen',
		saved: 'Naam gewijzigd.',
		name: 'Naam',
		nameMissing: 'Vul uw naam in.'
	},

	changePassword: {
		title: 'Wachtwoord wijzigen',
		changed: 'Wachtwoord gewijzigd. U bent op andere apparaten uitgelogd.',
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
		vatSchemeSince: 'Geldt vanaf',
		vatSchemeSinceHint: 'Wat van vóór deze dag is, houdt de oude regeling.',
		vatSchemeSinceMissing: 'Vul in vanaf welke dag de nieuwe regeling geldt.',
		vatSchemeSinceInvalid: 'Vul een datum in vanaf 2000, hooguit een jaar vooruit.',
		/** Entered under the scheme before, and dated after the change. */
		costsLeftBehind: (count: number, date: string) =>
			count === 1
				? `1 kostenpost vanaf ${date} volgt nog de oude btw-regeling.`
				: `${count} kostenposten vanaf ${date} volgen nog de oude btw-regeling.`,
		invoicesLeftBehind: (numbers: string) =>
			`Al aangemaakte facturen met de oude btw-regeling veranderen niet: ${numbers}.`,
		/** Entered while VAT was not deducted, so it was not asked for. */
		costsWithoutVat: (count: number, date: string) =>
			count === 1
				? `1 kostenpost vanaf ${date} staat zonder btw. Vul de btw daar in als die op de bon staat.`
				: `${count} kostenposten vanaf ${date} staan zonder btw. Vul de btw daar in als die op de bon staat.`,
		bringCostsAlong: 'Btw van deze kosten aanpassen',
		backToInvoice: 'Terug naar de factuur',
		costsBroughtAlong: 'De btw van de kosten is aangepast.',
		/** How a detail is named in the sentence that lists what is still missing. */
		missing: {
			name: 'bedrijfsnaam',
			address: 'adres',
			postcode: 'postcode',
			city: 'plaats',
			kvk: 'KvK-nummer',
			vatId: 'btw-identificatienummer',
			iban: 'IBAN'
		},
		vatPeriod: 'Aangifte per',
		vatPeriods: { month: 'Maand', quarter: 'Kwartaal', year: 'Jaar' },
		vatPeriodSince: 'Vanaf jaar',
		vatPeriodSinceHint: 'Een jaar waarin u al aangifte deed, verandert niet.',
		vatPeriodMissing: 'Kies een aangifteperiode.'
	},

	appearance: {
		title: 'Weergave',
		explained: 'Geldt alleen voor dit apparaat.',
		themes: {
			auto: { label: 'Automatisch', description: 'Volgt de instelling van uw apparaat.' },
			light: { label: 'Licht', description: 'Altijd licht.' },
			dark: { label: 'Donker', description: 'Altijd donker.' }
		}
	},

	logo: {
		title: 'Factuuropmaak',
		logo: 'Logo',
		download: 'Download voorbeeld',
		fileName: 'Voorbeeldfactuur.pdf',
		none: 'Nog geen logo.',
		current: 'Uw logo',
		add: 'Logo toevoegen',
		change: 'Logo wijzigen',
		choose: 'Bestand kiezen',
		replace: 'Vervangen',
		remove: 'Logo verwijderen',
		size: 'Grootte',
		saved: 'Logo opgeslagen.',
		example: {
			mark: 'Voorbeeld',
			business: 'Uw bedrijfsnaam',
			client: 'Voorbeeldklant B.V.',
			address: 'Voorbeeldstraat 1',
			postcode: '1234 AB',
			city: 'Voorbeeldstad',
			lines: ['Voorbeeldwerkzaamheden', 'Voorbeeldmateriaal'] as const
		},
		explained: 'PNG, JPG of SVG.',
		problems: {
			missing: 'Kies een bestand.',
			unreadable:
				'Dit bestand kan niet worden gelezen. Kies een PNG, JPG of SVG, of sla uw logo opnieuw op als PNG.',
			'wrong-type': 'Kies een gewone PNG of een JPG.',
			'too-large': 'Dit bestand is te groot. Kies een bestand tot 1 MB.',
			'too-many-pixels': 'Deze afbeelding is te groot. Kies hoogstens 2000 bij 2000 pixels.',
			broken: 'Dit bestand is beschadigd. Sla uw logo opnieuw op en probeer het nog eens.'
		}
	},

	vatSchemes: {
		standard: {
			label: 'Btw-plichtig',
			description: 'U berekent btw en doet btw-aangifte.'
		},
		kor: {
			label: 'Kleineondernemersregeling (KOR)',
			description:
				'U berekent geen btw en doet geen btw-aangifte. Is er btw naar u verlegd, dan doet u daarvoor wel aangifte.'
		},
		exempt: {
			label: 'Vrijgesteld van btw',
			description:
				'U levert alleen vrijgestelde goederen of diensten, bijvoorbeeld zorg, onderwijs of verzekeringen.'
		}
	},

	clients: {
		search: 'Zoek op naam, plaats of e-mail',
		noneFound: 'Geen contacten gevonden.',
		receive: 'Te ontvangen',
		pay: 'Te betalen',
		costsOf: (year: number) => `Kosten ${year}`,
		late: 'Te laat',
		lateAmount: (amount: string) => `waarvan ${amount} te laat`,
		revenue: (year: number) => `Omzet ${year}`,
		usuallyPays: 'Betaalt meestal binnen',
		phone: 'Telefoonnummer',
		title: 'Contacten',
		add: 'Nieuw contact',
		none: 'Nog geen contacten.',
		edit: 'Contact wijzigen',
		checkFields: 'Controleer de gemarkeerde velden.',
		client: 'Contact',
		name: 'Naam',
		contact: 'Contactpersoon',
		email: 'E-mailadres',
		addressGroup: 'Adres',
		forInvoices: '(nodig voor een factuur)',
		address: 'Straat en huisnummer',
		postcode: 'Postcode',
		city: 'Plaats',
		business: 'Zakelijk',
		kvk: 'KvK-nummer',
		vatId: 'Btw-identificatienummer',
		paymentTermDays: 'Betalingstermijn (dagen)',
		paymentTermHint: (days: number) =>
			`Laat leeg voor de standaard van ${days === 1 ? '1 dag' : `${days} dagen`}.`,
		nameMissing: 'Vul een naam in.',
		attention: (name: string) => `T.a.v. ${name}`,
		kvkLine: (kvk: string) => `KvK ${kvk}`,
		vatIdLine: (vatId: string) => `Btw-id ${vatId}`,
		paymentTermLine: (days: string) => `Betalingstermijn ${days}`,
		change: 'Wijzigen',
		invoices: 'Facturen',
		costs: 'Kosten',
		nothingYet: 'Nog geen facturen of kosten.',
		delete: 'Contact verwijderen',
		deleteQuestion: 'Weet u zeker dat u dit contact wilt verwijderen?',
		deleteConfirm: 'Ja, verwijderen',
		inUse: 'Een contact met facturen of kosten kan niet worden verwijderd.',
		merge: {
			title: 'Samenvoegen',
			with: (name: string) => `Samenvoegen met ${name}`,
			choose: 'Kies een contact',
			next: 'Verder',
			question: (gone: string, keep: string) => `${gone} samenvoegen met ${keep}?`,
			moves: (what: string, keep: string) => `Naar ${keep}: ${what}.`,
			nothingMoves: 'Er zijn geen facturen of kosten om te verplaatsen.',
			invoices: (count: number) => (count === 1 ? '1 factuur' : `${count} facturen`),
			costs: (count: number) => (count === 1 ? '1 kostenpost' : `${count} kostenposten`),
			drafts: (count: number) =>
				count === 1 ? '1 concept bij de kosten' : `${count} concepten bij de kosten`,
			removed: (gone: string) => `${gone} verdwijnt. Dit kan niet ongedaan worden gemaakt.`,
			issuedKept: 'Aangemaakte facturen veranderen niet.',
			dropped: 'Deze gegevens vervallen:',
			swap: 'Andersom',
			confirm: 'Ja, samenvoegen'
		},
		/** How a detail is named in the sentence that lists what is still missing. */
		missing: {
			address: 'adres',
			postcode: 'postcode',
			city: 'plaats'
		}
	},

	invoiceNumber: {
		title: 'Volgend factuurnummer',
		explanation:
			'Een factuur krijgt zijn nummer als u hem aanmaakt. Elk jaar begint de nummering opnieuw bij 1.',
		lastUsed: (number: string) => `Laatst gebruikt: ${number}.`,
		noneUsed: (year: number) => `Nog geen facturen in ${year}.`,
		warning: (year: number) =>
			`Factuurnummers moeten doorlopen. Kies alleen een ander nummer als u in ${year} al facturen in een ander programma hebt gemaakt.`,
		invalid: 'Vul een nummer in van 1 tot en met 999999.',
		tooLow: (number: string) => `Kies een nummer na ${number}, het laatste nummer dat is gebruikt.`,
		saved: (number: string) => `Opgeslagen. De volgende factuur krijgt nummer ${number}.`
	},

	invoices: {
		title: 'Facturen',
		add: 'Nieuwe factuur',
		none: 'Nog geen facturen.',
		noneHere: 'Geen facturen.',
		count: (count: number) => (count === 1 ? '1 factuur' : `${count} facturen`),
		needsClient: 'Een factuur is voor een contact. Maak eerst een contact aan.',
		filter: 'Filter',
		filters: {
			all: 'Alle',
			draft: 'Concepten',
			open: 'Open',
			paid: 'Betaald'
		},
		noneFound: 'Geen facturen gevonden.',
		search: 'Zoek op nummer, klant of bedrag',
		outstanding: 'Openstaand',
		columns: {
			number: 'Nummer',
			client: 'Klant',
			date: 'Datum',
			due: 'Vervaldatum',
			state: 'Status',
			amount: 'Bedrag'
		},
		lateAmount: (amount: string) => `waarvan ${amount} te laat`,
		/** Under the amount of an invoice in a list, when a part of it was settled. */
		stillOpen: (amount: string) => `nog ${amount}`,
		ofTotal: (amount: string) => `van ${amount}`,
		states: {
			draft: 'Concept',
			open: 'Open',
			late: 'Te laat',
			paid: 'Betaald',
			refund: 'Terugbetalen',
			credited: 'Gecrediteerd',
			'credit-note': 'Creditfactuur'
		},

		edit: 'Factuur wijzigen',
		editCredit: 'Creditfactuur wijzigen',
		checkFields: 'Controleer de gemarkeerde velden.',
		client: 'Klant',
		searchClient: 'Zoek een contact',
		noClientFound: 'Geen contact gevonden.',
		invoiceDate: 'Factuurdatum',
		deliveryDate: 'Leverdatum',
		dueDate: 'Vervaldatum',
		reference: 'Referentie',
		number: 'Factuurnummer',
		clientVatId: 'Btw-id klant',
		lines: 'Regels',
		line: (n: number) => `Regel ${n}`,
		description: 'Omschrijving',
		quantity: 'Aantal',
		unitPrice: 'Prijs',
		pricesExVat: 'Prijzen zijn exclusief btw.',
		exVat: 'excl. btw',
		period: 'Periode',
		periodFrom: 'Datum of vanaf',
		periodTo: 't/m',
		periodChoice: 'Snelle keuze',
		periodChoose: 'Kies…',
		periodBelow: 'Op alle regels hieronder toepassen',
		vat: 'Btw',
		amount: 'Bedrag',
		moveLine: (n: number) => `Regel ${n} verplaatsen`,
		addLine: 'Regel toevoegen',
		removeLine: (n: number) => `Regel ${n} verwijderen`,
		note: 'Opmerking',
		noteHint: 'Komt onder de bedragen op de factuur.',
		/** A kind of VAT as a choice on a line. `rate` is the percentage of the year. */
		vatChoice: {
			high: (rate: number) => `${rate}%`,
			low: (rate: number) => `${rate}%`,
			zero: () => '0%',
			'reverse-high': (rate: number) => `Verlegd (${rate}%)`,
			'reverse-low': (rate: number) => `Verlegd (${rate}%)`,
			none: () => 'Geen btw'
		},

		draftTitle: 'Conceptfactuur',
		creditDraftTitle: 'Conceptcreditfactuur',
		invoiceTitle: (number: string) => `Factuur ${number}`,
		creditTitle: (number: string) => `Creditfactuur ${number}`,
		change: 'Wijzigen',
		viewPdf: 'Pdf bekijken',
		share: 'Delen',
		copy: 'Kopiëren',
		copied: 'De kopie staat klaar als concept.',
		/** Behind that, when the lines of the invoice had periods. */
		copiedPeriods: {
			moved: 'De periodes zijn doorgeschoven.',
			dropped: 'Vul de periodes opnieuw in.',
			partly: 'Niet alle periodes zijn doorgeschoven. Vul de andere opnieuw in.'
		},
		issue: 'Factuur aanmaken',
		issueCredit: 'Creditfactuur aanmaken',
		/** Followed by the number and a full stop. */
		firstNumber: (year: number) => `Het eerste factuurnummer van ${year} wordt`,
		otherNumber: 'Ander nummer instellen',
		oldDate: (date: string) => `De factuurdatum is ${date}.`,
		dateToday: 'Op vandaag zetten',
		filedBefore:
			'De btw-aangifte over deze periode is al ingediend. Deze factuur wijzigt die aangifte.',
		unprintable: (signs: string) =>
			`Deze tekens kunnen niet in de pdf en komen als lege vakjes op de factuur: ${signs}`,
		issued: (number: string) => `Factuur ${number} is aangemaakt.`,
		creditIssued: (number: string) => `Creditfactuur ${number} is aangemaakt.`,
		changed: 'De wijzigingen zijn opgeslagen.',
		editIssued: (number: string) => `Factuur ${number} wijzigen`,
		editIssuedCredit: (number: string) => `Creditfactuur ${number} wijzigen`,
		changeConfirm: 'Ja, wijzigen',
		alreadyIssued:
			'Deze factuur is al aangemaakt. Hebt u hem al naar uw klant gestuurd? Stuur dan ook de gewijzigde factuur. De vorige versie blijft bewaard.',
		changedMeanwhile:
			'Deze factuur is intussen gewijzigd, in een ander venster of op een ander apparaat. Uw wijzigingen zijn niet opgeslagen.',
		openAgain: 'Factuur opnieuw openen',
		changedBeforeIssue:
			'Deze factuur is intussen gewijzigd en nog niet aangemaakt. Controleer hem en maak hem daarna aan.',
		/** When issuing it means more by now than the screen said. */
		notIssuedYet: 'Deze factuur is nog niet aangemaakt. Controleer hem en maak hem daarna aan.',
		earlierVersions: 'Eerdere versies',
		earlierVersion: 'eerdere versie',
		pdfOf: (moment: string) => `Pdf van ${moment}`,
		hasCreditNote: 'Deze factuur heeft een creditfactuur en kan daarom niet meer worden gewijzigd.',
		deleteDraft: 'Concept verwijderen',
		deleteQuestion: 'Weet u zeker dat u dit concept wilt verwijderen?',
		deleteConfirm: 'Ja, verwijderen',
		removed: (number: string) => `Factuur ${number} is verwijderd.`,
		draftRemoved: 'Het concept is verwijderd.',
		creditRemoved: 'De creditfactuur is verwijderd.',
		deleteInvoice: 'Factuur verwijderen',
		deleteCredit: 'Creditfactuur verwijderen',
		deleteInvoiceQuestion: (number: string) =>
			`Weet u zeker dat u factuur ${number} wilt verwijderen? Dit kan niet ongedaan worden gemaakt.`,
		deleteCreditQuestion: (number: string) =>
			`Weet u zeker dat u creditfactuur ${number} wilt verwijderen? Dit kan niet ongedaan worden gemaakt.`,
		deleteSent:
			'Hebt u hem al verstuurd? Maak dan een creditfactuur. Verstuurde facturen moet u 7 jaar bewaren.',
		deleteCreditSent: 'Hebt u hem al verstuurd? Verstuurde facturen moet u 7 jaar bewaren.',
		deleteLeavesGap:
			'Het factuurnummer wordt niet opnieuw gebruikt. Er ontbreekt daarna een nummer.',
		notReady: 'Deze factuur kan nog niet worden aangemaakt.',
		notSaved: 'De wijzigingen zijn niet opgeslagen.',
		blockers: {
			company: (missing: string) =>
				`Uw bedrijfsgegevens zijn niet compleet. Ontbreekt: ${missing}.`,
			completeCompany: 'Bedrijfsgegevens invullen',
			client: (missing: string) =>
				`De gegevens van de klant zijn niet compleet. Ontbreekt: ${missing}.`,
			clientVatId:
				'Bij btw verlegd moet het btw-identificatienummer van de klant op de factuur staan.',
			completeClient: 'Contact wijzigen',
			noLines: 'De factuur heeft nog geen regels.',
			negativeTotal:
				'Het totaal van een factuur kan niet negatief zijn. Geef een bedrag terug met een creditfactuur.',
			creditNotNegative: 'Het totaal van een creditfactuur moet negatief zijn.',
			creditTooLarge: (number: string) =>
				`De creditfactuur geeft meer terug dan op factuur ${number} staat, in totaal of per btw-tarief.`,
			creditBeforeInvoice: (number: string) =>
				`De datum van de creditfactuur ligt vóór de datum van factuur ${number}.`,
			mixedSchemes:
				'De regels vallen onder verschillende btw-regelingen. Maak per regeling een aparte factuur.'
		},
		korLimit: (limit: string) =>
			`Met deze factuur komt u dit jaar boven ${limit} omzet. Dan vervalt de kleineondernemersregeling en moet u over deze factuur btw berekenen. Meld u af voor de KOR bij de Belastingdienst en pas daarna uw btw-regeling aan bij Instellingen > Btw.`,
		changeVatScheme: 'Btw-regeling wijzigen',

		payments: 'Betalingen',
		received: (date: string) => `Ontvangen op ${date}`,
		refunded: (date: string) => `Terugbetaald op ${date}`,
		paidOn: 'Betaald op',
		refundedOn: 'Terugbetaald op',
		paymentAmount: 'Bedrag',
		addPayment: 'Betaling toevoegen',
		addReceipt: 'Ontvangen betaling toevoegen',
		savePayment: 'Betaling opslaan',
		saveRefund: 'Terugbetaling opslaan',
		owedBack: (amount: string) => `Nog terug te betalen: ${amount}`,
		owedBackExplained: 'Uw klant heeft meer betaald dan de factuur nu vraagt.',
		owedBackOn: (amount: string, number: string) =>
			`Nog terug te betalen: ${amount}. Leg de terugbetaling vast bij factuur ${number}.`,
		removePayment: 'Betaling verwijderen',
		removePaymentLabel: (amount: string, date: string) =>
			`Betaling van ${amount} op ${date} verwijderen`,
		removePaymentQuestion: (amount: string, date: string) =>
			`Weet u zeker dat u de betaling van ${amount} op ${date} wilt verwijderen?`,
		removeRefundQuestion: (amount: string, date: string) =>
			`Weet u zeker dat u de terugbetaling van ${amount} op ${date} wilt verwijderen?`,
		paymentsChanged:
			'De betalingen zijn intussen gewijzigd. Er is niets opgeslagen. Controleer de betalingen hieronder.',
		deletePayments: 'De betalingen bij deze factuur worden ook verwijderd.',
		dueOn: (date: string) => `Vervaldatum ${date}`,
		dateInFuture: 'Deze datum ligt in de toekomst.',
		dateTooEarly: 'Deze datum ligt meer dan een jaar voor de factuurdatum.',
		makeCredit: 'Creditfactuur maken',
		creditedBy: (number: string) => `Gecrediteerd met creditfactuur ${number}.`,
		creditDraftExplained: 'Neemt de hele factuur terug. Voor een deel: kies Wijzigen.',
		creditDraftWaiting: 'Er staat een creditfactuur in concept klaar.',
		openCreditDraft: 'Concept bekijken',
		creditFor: (number: string) => `Creditfactuur bij factuur ${number}.`,
		openAmount: (amount: string) => `Nog te betalen: ${amount}`,
		onBankReceived: (date: string, amount: string, name: string) =>
			`Op ${date} is ${amount} bijgeschreven${name && ` van ${name}`}.`,
		onBankPaid: (date: string, amount: string, name: string) =>
			`Op ${date} is ${amount} afgeschreven${name && ` naar ${name}`}.`,

		invalid: {
			client: 'Kies een contact.',
			paymentAmount: 'Vul een bedrag in, bijvoorbeeld 85,00.',
			refundTooLarge: (amount: string) => `U hoeft niet meer dan ${amount} terug te betalen.`,
			date: 'Vul een geldige datum in.',
			yearUnknown: (year: number) =>
				`Stuiver kent de btw-tarieven van ${year} nog niet. Werk Stuiver bij naar de nieuwste versie.`,
			yearTooEarly: (first: number) =>
				`Stuiver werkt vanaf ${first}. Kies een datum in ${first} of later.`,
			otherYear: (number: string, year: number) =>
				`Factuur ${number} hoort bij ${year}. Kies een datum in ${year}.`,
			deliveryFarOff: 'Deze datum ligt meer dan een jaar voor of na de factuurdatum.',
			periodOrder: 'Deze datum ligt voor de begindatum.',
			periodFarOff: 'Deze periode ligt te ver van de factuurdatum.',
			tooManyBreaks: (max: number) => `Gebruik maximaal ${max} regeleinden.`,
			noLines: 'Vul minstens één regel in.',
			tooManyLines: (max: number) => `Een factuur heeft maximaal ${max} regels.`,
			description: 'Vul een omschrijving in.',
			quantity: 'Vul een aantal in, bijvoorbeeld 1 of 7,5.',
			price: 'Vul een bedrag in, bijvoorbeeld 85,00.',
			tooLarge: 'Dit bedrag is te groot.'
		}
	},

	costs: {
		title: 'Kosten',
		add: 'Kosten toevoegen',
		none: 'Nog geen kosten.',
		noneFound: 'Geen kosten gevonden.',
		search: 'Zoek op leverancier of bedrag',
		edit: 'Kosten wijzigen',
		change: 'Wijzigen',
		copy: 'Kopiëren',
		checkFields: 'Controleer de gemarkeerde velden.',
		added: 'De kosten zijn opgeslagen.',
		view: 'Bekijken',
		removed: 'De kosten zijn verwijderd.',
		columns: {
			date: 'Datum',
			supplier: 'Leverancier',
			description: 'Omschrijving',
			category: 'Categorie',
			amount: 'Bedrag'
		},
		withReceipt: 'Met bon',
		count: (count: number) => (count === 1 ? '1 post' : `${count} posten`),
		date: 'Datum',
		supplier: 'Leverancier',
		supplierMeant: (name: string) => `Bedoelt u ${name}?`,
		description: 'Omschrijving',
		category: 'Categorie',
		chooseCategory: 'Kies een categorie',
		chooseVat: 'Kies de btw',
		categories: {
			purchases: 'Inkoop',
			office: 'Kantoorartikelen',
			software: 'Software en abonnementen',
			phone: 'Telefoon en internet',
			travel: 'Reiskosten',
			marketing: 'Reclame',
			premises: 'Huisvesting',
			insurance: 'Verzekeringen',
			training: 'Opleiding en vakliteratuur',
			administration: 'Administratie en advies',
			hospitality: 'Eten en drinken in de horeca',
			equipment: 'Apparatuur en inventaris',
			other: 'Overig'
		},
		amount: 'Bedrag',
		amountWithVat: 'Bedrag inclusief btw',
		kind: 'Soort',
		kinds: { receipt: 'Bon', invoice: 'Inkoopfactuur' },
		invoiceNumber: 'Factuurnummer',
		dueDate: 'Vervaldatum',
		dueDateNote: '(leeg: 30 dagen)',
		alreadyPaid: 'Al betaald',
		paidDate: 'Betaald op',
		numberMissing:
			'Zonder factuurnummer is de factuur niet volledig. U kunt de kosten wel opslaan.',
		sameNumber: 'U heeft al een factuur van deze leverancier met dit nummer.',
		invoiceHint:
			'Controleer of op de factuur staan: factuurnummer en datum, naam, adres en btw-id van de leverancier, uw naam en adres, wat er is geleverd, het bedrag zonder btw, het btw-tarief en de btw.',
		receiptNotEnough: (limit: string) =>
			`Boven ${limit} inclusief btw is een bon meestal niet genoeg om de btw af te trekken. Vraag een factuur op uw naam en kies dan ‘Inkoopfactuur’.`,
		toPayTitle: 'Te betalen inkoopfacturen',
		toPay: 'Te betalen',
		filter: 'Welke kosten',
		state: 'Status',
		states: {
			draft: 'Concept',
			open: 'Te betalen',
			receive: 'Te ontvangen',
			late: 'Te laat',
			paid: 'Betaald'
		},
		saveDraft: 'Als concept bewaren',
		draftTitle: 'Concept afmaken',
		draftExplained: 'Dit telt nog nergens mee. Vul de rest in en kies Opslaan.',
		draftSaved: 'Het concept is bewaard.',
		draftEmpty: 'Vul iets in of voeg een bon toe.',
		draftFinish: 'Nog afmaken',
		discardDraft: 'Concept verwijderen',
		noSupplier: 'Nog geen leverancier',
		draftsWaiting: (count: number) =>
			count === 1 ? '1 concept bij de kosten' : `${count} concepten bij de kosten`,
		onBank: 'Gekoppeld aan de bank',
		linkBank: 'Koppelen aan de bank',
		linkExplained: 'Deze afschrijvingen van hetzelfde bedrag zijn nog niet verwerkt.',
		link: 'Koppelen',
		linkFailed: 'Koppelen lukt niet meer. Kijk bij Bank.',
		late: 'Te laat',
		showAll: 'Alles',
		owedLate: (amount: string) => `waarvan ${amount} te laat`,
		markPaid: 'Betaald vastleggen',
		markReceived: 'Ontvangen vastleggen',
		receivedDate: 'Ontvangen op',
		markUnpaid: 'Toch niet betaald',
		paidOn: (date: string) => `Betaald op ${date}`,
		dueOn: (date: string) => `Te betalen uiterlijk ${date}`,
		lateSince: (date: string) => `Te laat: vervaldatum was ${date}`,
		paidWith: 'Betaald met',
		paidWithChoices: { business: 'Zakelijke rekening', private: 'Privé' },
		vat: 'Btw',
		vatKinds: {
			high: (percent: number) => `${percent}%`,
			low: (percent: number) => `${percent}%`,
			mixed: 'Meerdere tarieven',
			none: 'Geen btw',
			reverse: 'Btw verlegd',
			eu: 'Buitenland, binnen de EU',
			'outside-eu': 'Buitenland, buiten de EU'
		},
		vatAmount: 'Btw-bedrag op de bon',
		ofWhichVat: (amount: string) => `Waarvan ${amount} btw.`,
		/** Under the amount when the supplier charged no VAT and it is owed here. */
		vatOwedHere: (amount: string) =>
			`Op de factuur staat geen btw. U geeft ${amount} btw aan en trekt die weer af.`,
		/** For a business that deducts nothing, or a cost whose VAT cannot be deducted. */
		vatOwedNotDeducted: (amount: string) =>
			`Op de factuur staat geen btw. U geeft ${amount} btw aan en kunt die niet aftrekken.`,
		notReversed: 'Niet verlegd',
		insuranceTax: 'Assurantiebelasting is geen btw. U kunt die niet aftrekken.',
		vatNotDeductible: 'De btw op eten en drinken in de horeca is niet aftrekbaar.',
		receipt: 'Bon',
		chooseReceipt: 'Foto of pdf kiezen',
		otherReceipt: 'Andere kiezen',
		removeReceipt: 'Bon weghalen',
		viewReceipt: 'Bon bekijken',
		noReceipt: 'Geen bon toegevoegd.',
		addReceipt: 'Bon toevoegen',
		dropReceipt: 'Foto of pdf, ook te slepen.',
		longUse: 'Langer dan een jaar in gebruik',
		/** Under that box, which is only there for a purchase of the threshold or more. */
		possibleDouble:
			'Er staan nog kosten van deze leverancier met dezelfde datum en hetzelfde bedrag. Is dit dezelfde bon?',
		longUseNote: (threshold: string, withoutVat: boolean) =>
			`Iets van ${threshold} of meer${withoutVat ? ' zonder btw' : ''} dat langer dan een jaar meegaat, schrijft u over meerdere jaren af. Zonder vinkje telt het hele bedrag mee in het jaar van aankoop.`,
		usefulYears: 'Aantal jaren in gebruik',
		residualValue: 'Restwaarde',
		residualValueNote: 'Wat het na die jaren nog waard is.',
		depreciation: 'Afschrijving',
		depreciationYear: 'Jaar',
		bookValue: 'Boekwaarde eind jaar',
		usedFor: (years: number) => `${years} jaar in gebruik`,
		depreciatedSoFar: (amount: string, value: string) =>
			`Tot en met deze maand is ${amount} afgeschreven. De boekwaarde is nu ${value}.`,
		yearlyLimit: (percent: number) =>
			`Per jaar mag u hoogstens ${percent}% afschrijven. Daarom duurt het langer.`,
		noDisposal: 'Verkopen of wegdoen kan nog niet.',
		/** On the page of a depreciated purchase. */
		returnedThis: 'Teruggebracht? Wijzig de kosten en voer geen terugbetaling in.',
		/** In the form, when the amount is below zero. */
		returnedRefund:
			'Gaat het om iets waarop u afschrijft? Voer dan geen terugbetaling in, maar wijzig of verwijder de oorspronkelijke kosten.',
		receiptOf: (supplier: string) => `Bon van ${supplier}`,
		withoutVat: 'Bedrag zonder btw',
		vatOnReceipt: 'Btw',
		vatDeductible: 'Aftrekbare btw',
		vatOwed: 'Btw, aangeven en aftrekken',
		vatOwedOnly: 'Btw, zelf aangeven',
		delete: 'Kosten verwijderen',
		deleteQuestion: 'Weet u zeker dat u deze kosten wilt verwijderen?',
		deleteWithReceipt: 'De bon wordt ook verwijderd.',
		deleteConfirm: 'Ja, verwijderen',
		invalid: {
			paidWith: 'Kies waarmee is betaald.',
			date: 'Vul een geldige datum in.',
			dueBeforeDate: 'De vervaldatum ligt vóór de factuurdatum.',
			yearUnknown: (year: number) =>
				`Stuiver kent de btw-tarieven van ${year} nog niet. Werk Stuiver bij naar de nieuwste versie.`,
			yearTooEarly: (first: number) =>
				`Stuiver werkt vanaf ${first}. Kies een datum in ${first} of later.`,
			dateInFuture: 'Deze datum ligt in de toekomst.',
			supplierMissing: 'Vul een leverancier in.',
			categoryMissing: 'Kies een categorie.',
			amountMissing: 'Vul een bedrag in.',
			amount: 'Vul een bedrag in, bijvoorbeeld 12,50.',
			amountZero: 'Het bedrag kan niet 0 zijn.',
			amountTooLarge: 'Dit bedrag is te groot.',
			vat: 'Kies de btw.',
			vatAmountMissing: 'Vul het btw-bedrag van de bon in.',
			vatAmountTooLarge: 'De btw moet lager zijn dan het bedrag.',
			usefulYears: (min: number, max: number) => `Vul een aantal jaren in van ${min} tot ${max}.`,
			residualValueTooLarge: (cost: string) => `De restwaarde moet lager zijn dan ${cost}.`,
			receiptTooLarge: (megabytes: number) =>
				`Dit bestand is te groot. Kies een bestand tot ${megabytes} MB.`,
			receiptMissing: 'Kies een bestand.',
			receiptWrongType: 'Kies een foto (jpg, png of webp) of een pdf.'
		}
	},

	/** The texts on the invoice itself: the PDF and its preview on screen. */
	invoiceDocument: {
		invoice: 'Factuur',
		creditNote: 'Creditfactuur',
		draft: 'Concept',
		number: 'Factuurnummer',
		invoiceDate: 'Factuurdatum',
		deliveryDate: 'Leverdatum',
		dueDate: 'Vervaldatum',
		reference: 'Referentie',
		attention: (name: string) => `T.a.v. ${name}`,
		buyerVatId: (vatId: string) => `Btw-id ${vatId}`,
		description: 'Omschrijving',
		quantity: 'Aantal',
		unitPrice: 'Prijs',
		vat: 'Btw',
		amount: 'Bedrag',
		reversedShort: 'Verlegd',
		lineDate: (date: string) => `Leverdatum: ${date}`,
		linePeriod: (from: string, to: string) => `Periode: ${from} t/m ${to}`,
		subtotal: 'Subtotaal',
		vatLine: (rate: number) => `${rate}% btw`,
		vatLineOver: (rate: number, base: string) => `${rate}% btw over ${base}`,
		reversedLine: (rate: number) => `Btw verlegd (${rate}%)`,
		reversedLineOver: (rate: number, base: string) => `Btw verlegd (${rate}%) over ${base}`,
		total: 'Totaal',
		kor: 'Vrijgesteld van btw op grond van de kleineondernemersregeling.',
		exempt: 'Vrijgesteld van btw.',
		creditFor: (number: string, date: string) => `Creditfactuur bij factuur ${number} van ${date}.`,
		payment: (amount: string, dueDate: string, iban: string, holder: string, number: string) =>
			`Graag ${amount} uiterlijk ${dueDate} overmaken op ${iban} t.n.v. ${holder}, onder vermelding van factuurnummer ${number}.`,
		/** On a draft, which has no number yet. */
		paymentDraft: (amount: string, dueDate: string, iban: string, holder: string) =>
			`Graag ${amount} uiterlijk ${dueDate} overmaken op ${iban} t.n.v. ${holder}, onder vermelding van het factuurnummer.`,
		kvk: (kvk: string) => `KvK ${kvk}`,
		vatId: (vatId: string) => `Btw-id ${vatId}`,
		iban: (iban: string) => `IBAN ${iban}`,
		page: (n: number, of: number) => `Pagina ${n} van ${of}`,
		fileName: (title: string, number: string) => `${title} ${number}.pdf`,
		draftFileName: (title: string) => `${title} concept.pdf`
	},

	vat: {
		title: 'Btw-aangifte',
		periodName: ({ year, unit, n }: { year: number; unit: string; n: number }) => {
			if (unit === 'year') return `Jaar ${year}`;
			if (unit === 'quarter') return `${n}e kwartaal ${year}`;
			const months =
				'januari februari maart april mei juni juli augustus september oktober november december';
			return `${months.split(' ')[n - 1]} ${year}`;
		},
		range: (from: string, to: string) => `${from} t/m ${to}`,
		due: (date: string) => `Uiterlijk ${date}`,
		dueLong: (date: string) => `Aangifte en betaling uiterlijk ${date}`,
		states: {
			running: 'Loopt nog',
			open: 'In te dienen',
			late: 'Te laat',
			filed: 'Ingediend',
			changed: 'Gewijzigd',
			none: 'Geen aangifte'
		},
		box: 'Rubriek',
		base: 'Bedrag',
		tax: 'Btw',
		boxes: {
			'1a': 'Belast met hoog tarief',
			'1b': 'Belast met laag tarief',
			'1e': 'Belast met 0% of niet bij u belast',
			'2a': 'Btw naar u verlegd',
			'4a': 'Uit landen buiten de EU',
			'4b': 'Uit landen binnen de EU',
			'5a': 'Verschuldigde btw',
			'5b': 'Voorbelasting'
		},
		toPay: 'Te betalen',
		toReceive: 'Terug te vragen',
		stillToPay: 'Nog te betalen',
		stillToCome: 'Nog te ontvangen',
		/** Of a filed return, without saying whether it was paid. */
		declared: 'Aangegeven',
		claimed: 'Teruggevraagd',
		payBy: (date: string) => `Te betalen uiterlijk ${date}`,
		payLate: (date: string) => `Te laat: te betalen uiterlijk ${date}`,
		paidOn: (date: string) => `Betaald op ${date}`,
		receivedOn: (date: string) => `Ontvangen op ${date}`,
		paidDate: 'Betaald op',
		receivedDate: 'Ontvangen op',
		markPaid: 'Betaald vastleggen',
		markReceived: 'Ontvangst vastleggen',
		unmarkPaid: 'Toch niet betaald',
		unmarkReceived: 'Toch niet ontvangen',
		/** Of a return nobody said anything about. */
		notPaid: 'Nog niet betaald',
		notReceived: 'Nog niet ontvangen',
		costs: 'Kosten met btw',
		nothing: 'Geen in deze periode.',
		short: 'btw',
		takeOver: 'Neem deze bedragen over bij de Belastingdienst.',
		/** With the last return of a year. */
		privateUse:
			'Gebruikt u iets van de zaak ook privé, zoals telefoon, energie of auto? Vul dan zelf rubriek 1d in. Die zit niet in het bedrag hierboven.',
		markFiled: 'Markeren als ingediend',
		unmarkFiled: 'Toch niet ingediend',
		filedOn: (date: string) => `Ingediend op ${date}`,
		changed: (difference: string) =>
			`Na het indienen is er iets gewijzigd. Verschil in de btw: ${difference}.`,
		correctNext: (period: string) => `Dit verschil is verwerkt in de aangifte over ${period}.`,
		includes: (period: string, amount: string) =>
			`Inclusief een correctie over ${period}: ${amount}.`,
		correctYourself:
			'Corrigeer dit met het formulier Suppletie btw in Mijn Belastingdienst Zakelijk, binnen 8 weken nadat u de fout ontdekte.',
		correctPayLater: 'Betaal het verschil pas als u daarvoor een naheffingsaanslag krijgt.',
		correctExplained: 'Uitleg van de Belastingdienst',
		correctedAmounts: 'Hieronder staan de bedragen na correctie.',
		correctedTotal: 'Totaal na correctie',
		filedBefore: 'Eerder ingediend',
		moreToPay: 'Bij te betalen',
		moneyBack: 'Terug te krijgen',
		declaredAlready: 'Dit stond al in mijn aangifte',
		declaredQuestion: (period: string, difference: string) =>
			`De opgeslagen aangifte over ${period} krijgt de cijfers van nu. Het verschil van ${difference} wordt dan nergens meer gecorrigeerd.`,
		declaredConfirm: 'Ja, dit stond erin',
		markCorrected: 'Apart gecorrigeerd',
		unmarkCorrected: 'Correctie toch niet ingediend',
		correctedOn: (date: string) => `Correctie ingediend op ${date}`,
		stale: 'De cijfers zijn intussen gewijzigd. Controleer ze opnieuw.',
		waiting: 'In deze periode is nog niet verwerkt:',
		/** On an invoice or cost of a period that was filed. */
		filedWarning: 'De btw-aangifte over deze periode is al ingediend.',
		korTurnover: (year: number, turnover: string, limit: string) =>
			`Omzet ${year} voor de KOR: ${turnover} van ${limit}`,
		korRemaining: (amount: string) => `Nog ${amount} binnen de regeling.`,
		korExceeded:
			'De grens is overschreden. Meld u af voor de KOR en pas daarna uw btw-regeling aan.'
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
