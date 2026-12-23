import { getDb } from '#lib/server/db.ts';
import { exportYears } from '#lib/server/export.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ years: exportYears(getDb()) });
