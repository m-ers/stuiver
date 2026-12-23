import { getCompany } from '#lib/server/company.ts';
import { getDb } from '#lib/server/db.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = () => ({
	companyName: getCompany(getDb()).name
});
