import { fail, redirect } from '@sveltejs/kit';
import { texts } from '#lib/i18n/index.ts';
import { accountFrom } from '#lib/server/bank-account-form.ts';
import { addAccount, companyIban, listAccounts } from '#lib/server/bank-accounts.ts';
import { getDb } from '#lib/server/db.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const db = getDb();
		const account = accountFrom(db, await request.formData(), texts(locals.language));
		if (account.error) {
			return fail(400, { iban: account.typed, name: account.name, error: account.error });
		}
		db.transaction(() => {
			// The account of the invoices stays the first, also when another is added before
			// anything of it was read in.
			const own = companyIban(db);
			if (own && own !== account.iban && listAccounts(db).every((one) => one.iban === ''))
				addAccount(db, own, '');
			addAccount(db, account.iban, account.name);
		})();
		redirect(303, '/bank');
	}
};
