import { redirect } from '@sveltejs/kit';
import { missingForInvoices } from '#lib/company.ts';
import { getCompany } from '#lib/server/company.ts';
import { getDb } from '#lib/server/db.ts';
import { getName } from '#lib/server/profile.ts';
import { endSession } from '#lib/server/session-cookie.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const db = getDb();
	const company = getCompany(db);
	return {
		company,
		missing: missingForInvoices(company),
		name: getName(db),
		build: __BUILD_INFO__
	};
};

export const actions: Actions = {
	logout: ({ cookies }) => {
		endSession(cookies);
		redirect(303, '/login');
	}
};
