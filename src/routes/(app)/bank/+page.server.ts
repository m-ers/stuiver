import { fail, redirect } from '@sveltejs/kit';
import { readStatement } from '#lib/bank/read.ts';
import { MAX_FILE_BYTES, StatementError } from '#lib/bank/statement.ts';
import { texts } from '#lib/i18n/index.ts';
import {
	candidates,
	importStatements,
	listBankLines,
	listImports,
	removeImport,
	statementBalance,
	suggest,
	type AccountAnswers,
	type ImportFile
} from '#lib/server/bank.ts';
import { listAccounts } from '#lib/server/bank-accounts.ts';
import { getDb } from '#lib/server/db.ts';
import { readBookings } from '#lib/server/ledger.ts';
import { parseId } from '#lib/server/params.ts';
import { bankBalance } from '#lib/ledger/bookings.ts';
import { accountBalances } from '#lib/ledger/balances.ts';
import type { Actions, PageServerLoad } from './$types';

/** What one upload may hold in all: under the limit of the server on a whole request. */
const MAX_UPLOAD_BYTES = 2 * MAX_FILE_BYTES;

export const load: PageServerLoad = ({ url }) => {
	const db = getDb();
	const all = listBankLines(db);
	const show = url.searchParams.get('show') === 'done' ? ('done' as const) : ('open' as const);
	const open = all.filter((line) => line.kind === null);
	const from = show === 'open' && open.length > 0 ? candidates(db) : null;
	const lines = (show === 'open' ? open : all.filter((line) => line.kind !== null)).map((line) => {
		if (!from) return { ...line, hint: null };
		const found = suggest(line, from);
		const hint = found.transfer
			? { transfer: true }
			: found.combination
				? { invoices: found.combination.map((one) => one.number) }
				: found.invoices[0]
					? { invoice: found.invoices[0].number }
					: found.costs[0]
						? { cost: found.costs[0].supplier }
						: null;
		return { ...line, hint };
	});

	const bookings = readBookings(db);
	const accounts = listAccounts(db).map((account) => {
		const statement = statementBalance(db, account.iban);
		return {
			...account,
			balance: bankBalance(bookings, account.id),
			// A difference says something once every line up to that day has been looked at.
			statement: statement && {
				...statement,
				stuiver: open.some((line) => line.iban === account.iban && line.date <= statement.date)
					? null
					: bankBalance(bookings, account.id, statement.date)
			}
		};
	});
	const onTheWay = accountBalances(bookings, { from: '1000-01-01', to: '9999-12-31' }).find(
		(one) => one.id === 'transit'
	)!.closing;
	const done = url.searchParams.get('done');
	const number = (name: string) => Math.max(0, Number(url.searchParams.get(name)) || 0);

	return {
		show,
		lines,
		openCount: open.length,
		any: all.length > 0,
		accounts,
		onTheWay,
		total: accounts.reduce((sum, account) => sum + account.balance, onTheWay),
		imports: listImports(db),
		done: done === 'saved' || done === 'imported' || done === 'undone' ? done : null,
		line: parseId(url.searchParams.get('line')),
		result: {
			added: number('added'),
			known: number('known'),
			other: number('other'),
			transfers: number('transfers')
		}
	};
};

export const actions: Actions = {
	import: async ({ request, locals }) => {
		const t = texts(locals.language);
		const refuse = (message: string) => fail(400, { error: message, unknown: null });
		const form = await request.formData();
		const given = form
			.getAll('file')
			.filter((file): file is File => file instanceof File && file.size > 0);
		if (given.length === 0) return refuse(t.bank.invalid.missing);
		if (given.reduce((sum, file) => sum + file.size, 0) > MAX_UPLOAD_BYTES) {
			return refuse(t.bank.invalid['too-large']);
		}

		const files: ImportFile[] = [];
		for (const file of given) {
			const name = file.name.replace(/[\u0000-\u001f\u007f]/g, '').slice(-120);
			try {
				const bytes = new Uint8Array(await file.arrayBuffer());
				files.push({ name, statement: readStatement(bytes) });
			} catch (error) {
				if (!(error instanceof StatementError)) throw error;
				return refuse(t.bank.inFile(name, t.bank.invalid[error.problem]));
			}
		}
		// What was answered when asked about an IBAN that was not known.
		const answers: AccountAnswers = new Map(
			form.getAll('asked').map((iban) => {
				const business = form.getAll('business').includes(iban);
				return [String(iban), { business, name: String(form.get(`name:${iban}`) ?? '') }];
			})
		);
		const result = importStatements(getDb(), files, answers);
		if (!result.ok && result.reason === 'unknown-account') {
			// Asked again with all of them, so that the earlier answers are not lost.
			const unknown = [...new Set([...answers.keys(), ...result.ibans])];
			return fail(400, { error: null, unknown });
		}
		if (!result.ok) return refuse(t.bank.invalid[result.reason]);
		const { added, known, otherAccount, transfers } = result;
		redirect(
			303,
			`/bank?done=imported&added=${added}&known=${known}&other=${otherAccount}&transfers=${transfers}`
		);
	},

	removeFile: async ({ request }) => {
		const given = (await request.formData()).get('import');
		const id = parseId(typeof given === 'string' ? given : null);
		if (id !== null) removeImport(getDb(), id);
		redirect(303, '/bank');
	}
};
