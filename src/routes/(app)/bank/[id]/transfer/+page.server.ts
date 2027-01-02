import { error, fail, redirect } from '@sveltejs/kit';
import { texts } from '#lib/i18n/index.ts';
import { accountFrom } from '#lib/server/bank-account-form.ts';
import { addAccount, listAccounts } from '#lib/server/bank-accounts.ts';
import { listAfter } from '#lib/server/bank-form.ts';
import { decide, getBankLine, type BankLine } from '#lib/server/bank.ts';
import { getDb } from '#lib/server/db.ts';
import { parseId } from '#lib/server/params.ts';
import type { Actions, PageServerLoad } from './$types';

function openLine(param: string): BankLine {
	const id = parseId(param);
	const line = (id !== null && getBankLine(getDb(), id)) || error(404);
	if (line.kind !== null) redirect(303, `/bank/${line.id}`);
	return line;
}

export const load: PageServerLoad = ({ params }) => {
	const line = openLine(params.id);
	const accounts = listAccounts(getDb()).filter((one) => one.iban !== line.iban);
	return {
		id: line.id,
		amount: line.amount,
		accounts,
		counterIban: accounts.some((one) => one.iban === line.counterIban) ? '' : line.counterIban
	};
};

export const actions: Actions = {
	choose: async ({ params, request, locals }) => {
		const line = openLine(params.id);
		const accountId = parseId(String((await request.formData()).get('account') ?? ''));
		const result = accountId !== null && decide(getDb(), line.id, { kind: 'transfer', accountId });
		if (!result || !result.ok) {
			return fail(400, { error: texts(locals.language).bank.notPossible });
		}
		redirect(303, listAfter(line.id));
	},

	add: async ({ params, request, locals }) => {
		const db = getDb();
		const line = openLine(params.id);
		const account = accountFrom(db, await request.formData(), texts(locals.language));
		const ibanError = account.iban === line.iban ? texts(locals.language).bank.accountExists : '';
		if (account.error || ibanError) {
			return fail(400, {
				iban: account.typed,
				name: account.name,
				ibanError: account.error ?? ibanError
			});
		}
		db.transaction(() => {
			const accountId = addAccount(db, account.iban, account.name);
			// Adding it may have said this of the line already.
			decide(db, line.id, { kind: 'transfer', accountId });
		})();
		redirect(303, listAfter(line.id));
	}
};
