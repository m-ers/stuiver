import { error, fail, redirect } from '@sveltejs/kit';
import { isIsoDate, latestWhenPast, parseDateInput, todayInTheNetherlands } from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { formatAmountInput, parseMoney } from '#lib/money.ts';
import { suggestedOpening } from '#lib/server/bank.ts';
import {
	companyIban,
	ensureAccount,
	hasNoLines,
	listAccounts,
	removeAccount,
	renameAccount,
	setOpening
} from '#lib/server/bank-accounts.ts';
import { getDb } from '#lib/server/db.ts';
import { parseId } from '#lib/server/params.ts';
import type { Actions, PageServerLoad } from './$types';

/** The account that is meant: the one named, or the first. Undefined before there is one. */
function accountFrom(given: unknown) {
	const accounts = listAccounts(getDb());
	if (typeof given !== 'string' || given === '') return { accounts, account: accounts[0] };
	const account = accounts.find((one) => one.id === parseId(given));
	return { accounts, account: account ?? error(404) };
}

export const load: PageServerLoad = ({ locals, url }) => {
	const db = getDb();
	const { accounts, account } = accountFrom(url.searchParams.get('account'));
	const set = account?.opening ?? null;
	const shown = set ?? (account ? suggestedOpening(db, account.iban) : null);
	return {
		id: account?.id ?? null,
		// A balance belongs to an account, so the account has to be known first.
		needsIban: !account && !companyIban(db),
		name: account?.name ?? '',
		iban: account?.iban ?? '',
		/** With one account there is nothing to tell apart. */
		several: accounts.length > 1,
		removable: account !== undefined && hasNoLines(db, account.id),
		isSet: set !== null,
		suggested: !set && shown !== null,
		date: shown?.date ?? '',
		amount: shown ? formatAmountInput(shown.amount, texts(locals.language).locale) : '',
		today: todayInTheNetherlands()
	};
};

export const actions: Actions = {
	save: async ({ request, locals }) => {
		const db = getDb();
		const t = texts(locals.language);
		const form = await request.formData();
		const text = (name: string) => String(form.get(name) ?? '').trim();
		const today = todayInTheNetherlands();
		const { accounts, account } = accountFrom(text('account'));
		if (!account && !companyIban(db)) redirect(303, '/bank/opening');
		const date = parseDateInput(text('date'), today, latestWhenPast(today)) ?? text('date');
		const amount = parseMoney(text('amount'));
		// One account among several may be given a name and no balance.
		const none = accounts.length > 1 && !text('date') && !text('amount');
		const errors: { date?: string; amount?: string } = {};
		if (!none && !isIsoDate(date)) errors.date = t.costs.invalid.date;
		else if (!none && date > today) errors.date = t.costs.invalid.dateInFuture;
		if (!none && amount === null) errors.amount = t.costs.invalid.amount;
		if (errors.date || errors.amount) {
			return fail(400, { errors, date, amount: text('amount'), name: text('name') });
		}
		db.transaction(() => {
			const id = account?.id ?? ensureAccount(db, companyIban(db));
			if (form.has('name')) renameAccount(db, id, text('name'));
			setOpening(db, id, none ? null : { date, amount: amount! });
		})();
		redirect(303, '/bank');
	},

	remove: async ({ request }) => {
		const { account } = accountFrom(String((await request.formData()).get('account') ?? ''));
		if (account) setOpening(getDb(), account.id, null);
		redirect(303, '/bank');
	},

	removeAccount: async ({ request }) => {
		const { account } = accountFrom(String((await request.formData()).get('account') ?? ''));
		if (account) removeAccount(getDb(), account.id);
		redirect(303, '/bank');
	}
};
