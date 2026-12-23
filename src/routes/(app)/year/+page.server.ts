import { redirect } from '@sveltejs/kit';
import { todayInTheNetherlands, yearOf } from '#lib/dates.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	redirect(307, `/year/${yearOf(todayInTheNetherlands())}`);
};
