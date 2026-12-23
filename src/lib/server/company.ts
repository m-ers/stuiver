import type Database from 'better-sqlite3';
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

export function saveCompany(db: Database.Database, company: Company): void {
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
