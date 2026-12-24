import type Database from 'better-sqlite3';
import type { Texts } from '../i18n/index.ts';
import { checkIban } from '../validation.ts';
import { listAccounts } from './bank-accounts.ts';

/** What was typed to add an account, and what is wrong with it. */
export function accountFrom(db: Database.Database, form: FormData, t: Texts) {
	const typed = String(form.get('iban') ?? '').trim();
	const name = String(form.get('name') ?? '').trim();
	const checked = checkIban(typed, t);
	const iban = checked.ok ? checked.value : '';
	const error = !checked.ok
		? checked.error
		: iban === ''
			? t.invalid.iban
			: listAccounts(db).some((account) => account.iban === iban)
				? t.bank.accountExists
				: undefined;
	return { iban, name, typed, error };
}
