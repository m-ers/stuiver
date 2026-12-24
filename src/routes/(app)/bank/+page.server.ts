import { fail, redirect } from '@sveltejs/kit';
import { readStatement } from '#lib/bank/read.ts';
import { MAX_FILE_BYTES, StatementError } from '#lib/bank/statement.ts';
import { texts } from '#lib/i18n/index.ts';
import {
	bankIbans,
	candidates,
	currentIban,
	getOpening,
	importStatements,
	listBankLines,
	listImports,
	removeImport,
	statementBalance,
	suggest,
	type ImportFile
} from '#lib/server/bank.ts';
import { getCompany } from '#lib/server/company.ts';
import { getDb } from '#lib/server/db.ts';
import { readBalances } from '#lib/server/ledger.ts';
import { parseId } from '#lib/server/params.ts';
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
		const hint = found.combination
			? { invoices: found.combination.map((one) => one.number) }
			: found.invoices[0]
				? { invoice: found.invoices[0].number }
				: found.costs[0]
					? { cost: found.costs[0].supplier }
					: null;
		return { ...line, hint };
	});

	const bankOn = (date: string) =>
		readBalances(db, { from: '1000-01-01', to: date }).find((one) => one.id === 'bank')!.closing;
	const statement = statementBalance(db);
	const done = url.searchParams.get('done');
	const number = (name: string) => Math.max(0, Number(url.searchParams.get(name)) || 0);
	const accounts = bankIbans(db);
	const own = getCompany(db).iban.replace(/ /g, '').toUpperCase();

	return {
		show,
		lines,
		openCount: open.length,
		any: all.length > 0,
		opening: getOpening(db),
		balance: bankOn('9999-12-31'),
		// A difference says something once every line up to that day has been looked at.
		statement: statement && {
			...statement,
			stuiver: open.some((line) => line.date <= statement.date) ? null : bankOn(statement.date)
		},
		imports: listImports(db),
		done: done === 'saved' || done === 'imported' || done === 'undone' ? done : null,
		line: parseId(url.searchParams.get('line')),
		result: { added: number('added'), known: number('known'), other: number('other') },
		// Which account a file is of only needs saying once there is more than one.
		severalAccounts: accounts.length > 1,
		otherIban: own && !accounts.includes(own) ? currentIban(db) : null
	};
};

export const actions: Actions = {
	import: async ({ request, locals }) => {
		const t = texts(locals.language);
		const refuse = (message: string) => fail(400, { error: message, changeIban: false });
		const given = (await request.formData())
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
		const result = importStatements(getDb(), files);
		if (!result.ok) {
			return fail(400, {
				error: t.bank.invalid[result.reason],
				changeIban: result.reason === 'other-account'
			});
		}
		redirect(
			303,
			`/bank?done=imported&added=${result.added}&known=${result.known}&other=${result.otherAccount}`
		);
	},

	removeFile: async ({ request }) => {
		const given = (await request.formData()).get('import');
		const id = parseId(typeof given === 'string' ? given : null);
		if (id !== null) removeImport(getDb(), id);
		redirect(303, '/bank');
	}
};
