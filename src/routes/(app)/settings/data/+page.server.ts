import { getDb, snapshotState } from '#lib/server/db.ts';
import { askedDiskProblem } from '#lib/server/disk.ts';
import { exportYears } from '#lib/server/export.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => ({
	years: exportYears(getDb()),
	copy: snapshotState(),
	/** Why the backup that was just asked for could not be downloaded. */
	downloadProblem: askedDiskProblem(url)
});
