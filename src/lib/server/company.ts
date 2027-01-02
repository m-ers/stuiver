import type Database from 'better-sqlite3';
import type { IsoDate } from '../dates.ts';
import type { PeriodChoice } from '../vat-period.ts';
import { ALWAYS, schemeOn, type SchemeChange } from '../vat-scheme.ts';
import { emptyCompany, type Company, type VatPeriod, type VatScheme } from '../company.ts';

type CompanyRow = {
	name: string;
	address: string;
	postcode: string;
	city: string;
	kvk: string;
	vat_id: string;
	vat_scheme: VatScheme;
	vat_period: VatPeriod;
	iban: string;
	account_holder: string;
	email: string;
	phone: string;
	payment_term_days: number;
};

export function getCompany(db: Database.Database): Company {
	const row = db.prepare('SELECT * FROM company WHERE id = 1').get() as CompanyRow | undefined;
	if (!row) return { ...emptyCompany };
	return {
		name: row.name,
		address: row.address,
		postcode: row.postcode,
		city: row.city,
		kvk: row.kvk,
		vatId: row.vat_id,
		vatScheme: row.vat_scheme,
		vatPeriod: row.vat_period,
		iban: row.iban,
		accountHolder: row.account_holder,
		email: row.email,
		phone: row.phone,
		paymentTermDays: row.payment_term_days
	};
}

/** Since when each VAT scheme applies, the oldest first. Empty before the first save. */
export const vatSchemes = (db: Database.Database): SchemeChange[] =>
	db.prepare('SELECT since, scheme FROM vat_scheme ORDER BY since').all() as SchemeChange[];

/** The VAT scheme of the business on a day. */
export const vatSchemeOn = (db: Database.Database, date: IsoDate): VatScheme =>
	schemeOn(vatSchemes(db), date);

/**
 * Records a scheme from `since` on. What was recorded from that day on gives way; what
 * applied before it stays.
 */
function recordScheme(db: Database.Database, scheme: VatScheme, since: IsoDate): void {
	const history = vatSchemes(db);
	if (history.length > 0 && history.at(-1)!.scheme === scheme) return;
	db.prepare('DELETE FROM vat_scheme WHERE since >= ?').run(since);
	const before = history.filter((change) => change.since < since);
	if (before.at(-1)?.scheme === scheme) return;
	db.prepare('INSERT INTO vat_scheme (since, scheme) VALUES (?, ?)').run(
		before.length > 0 ? since : ALWAYS,
		scheme
	);
}

/** From which year on the return is filed per month, quarter or year, the oldest first. */
export function vatPeriods(db: Database.Database): PeriodChoice[] {
	const saved = db
		.prepare('SELECT since, period FROM vat_period ORDER BY since')
		.all() as PeriodChoice[];
	return saved.length > 0 ? saved : [{ since: 0, period: getCompany(db).vatPeriod }];
}

/**
 * Records how the return is filed from the year `since` on. What was recorded from that year
 * on gives way; the years before it stay as they were.
 */
function recordPeriod(db: Database.Database, period: VatPeriod, since: number): void {
	const history = vatPeriods(db);
	if (history.at(-1)!.period === period) return;
	const kept = history.filter((choice) => choice.since < since);
	if (kept.at(-1)?.period !== period) kept.push({ since: kept.length > 0 ? since : 0, period });
	db.prepare('DELETE FROM vat_period').run();
	const add = db.prepare('INSERT INTO vat_period (since, period) VALUES (@since, @period)');
	for (const choice of kept) add.run(choice);
}

/**
 * Saves the business details. `company.vatScheme` is the scheme chosen last; `since` says
 * from which day a changed one applies, and without it the change counts for every date. In
 * the same way `periodSince` is the first year of a changed `company.vatPeriod`.
 */
export function saveCompany(
	db: Database.Database,
	company: Company,
	since = ALWAYS,
	periodSince = 0
): void {
	db.transaction(() => {
		recordScheme(db, company.vatScheme, since);
		recordPeriod(db, company.vatPeriod, periodSince);
		writeCompany(db, company);
	})();
}

/**
 * Saves the business details other than the VAT scheme: that one is only recorded once it
 * has been chosen.
 */
export function writeCompany(db: Database.Database, company: Company): void {
	db.prepare(
		`INSERT INTO company (id, name, address, postcode, city, kvk, vat_id, vat_scheme, vat_period,
			iban, account_holder,
			email, phone, payment_term_days, updated_at)
		 VALUES (1, @name, @address, @postcode, @city, @kvk, @vatId, @vatScheme, @vatPeriod, @iban, @accountHolder,
			@email, @phone, @paymentTermDays, @updatedAt)
		 ON CONFLICT (id) DO UPDATE SET
			name = excluded.name, address = excluded.address, postcode = excluded.postcode,
			city = excluded.city, kvk = excluded.kvk, vat_id = excluded.vat_id,
			vat_scheme = excluded.vat_scheme,
			vat_period = excluded.vat_period, iban = excluded.iban,
			account_holder = excluded.account_holder, email = excluded.email, phone = excluded.phone,
			payment_term_days = excluded.payment_term_days, updated_at = excluded.updated_at`
	).run({ ...company, updatedAt: new Date().toISOString() });
}
