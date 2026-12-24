import { fail, redirect, type RequestEvent } from '@sveltejs/kit';
import {
	readCompanySection,
	toFormValues,
	type CompanyFormErrors,
	type CompanySection
} from '../company.ts';
import { texts } from '../i18n/index.ts';
import { getCompany, saveCompany, vatSchemes, writeCompany } from './company.ts';
import { getDb } from './db.ts';
import { returnPath } from './params.ts';

/** The scheme chosen before; none as long as none was chosen. */
export const savedScheme = () => vatSchemes(getDb()).at(-1)?.scheme;

export const companyValues = () => toFormValues(getCompany(getDb()));

/** Saves the form of one subject of the business details. */
export async function saveSection(
	section: CompanySection,
	{ request, locals, url }: Pick<RequestEvent, 'request' | 'locals' | 'url'>
) {
	const db = getDb();
	const form = await request.formData();
	const { values, errors, company, since } = readCompanySection(
		section,
		form,
		getCompany(db),
		texts(locals.language),
		savedScheme()
	);
	if (!company) return fail(400, { values, errors, saved: false });
	if (section === 'vat') saveCompany(db, company, since);
	else writeCompany(db, company);
	const back = returnPath(url);
	if (back) redirect(303, back);
	const none: CompanyFormErrors = {};
	return { values: toFormValues(company), errors: none, saved: true };
}
