import { formatIban } from '../validation.ts';

/** How an account is called on screen: by its name, and else by its number. */
export const accountLabel = (account: { name: string; iban: string }, fallback: string) =>
	account.name || (account.iban && formatIban(account.iban)) || fallback;

/** As long as the name of an account may be. */
export const MAX_ACCOUNT_NAME = 40;
