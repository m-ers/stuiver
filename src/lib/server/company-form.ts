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
import { leftBehind } from './scheme-change.ts';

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
	const { values, errors, company, since, periodSince } = readCompanySection(
		section,
		form,
		getCompany(db),
		texts(locals.language),
		savedScheme()
	);
	if (!company) return fail(400, { values, errors, saved: false, left: null });
	if (section === 'vat') saveCompany(db, company, since, periodSince);
	else writeCompany(db, company);
	// A day comes only with another scheme than the one before.
	const left = since === undefined ? null : leftBehind(db, since);
	const back = returnPath(url);
	// Stays when something still follows the scheme before: that is only said here.
	if (back && !left) redirect(303, back);
	const none: CompanyFormErrors = {};
	return { values: toFormValues(company), errors: none, saved: true, left };
}
