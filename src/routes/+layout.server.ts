import type { LayoutServerLoad } from './$types';

/** Tells every page which language to show its texts in. */
export const load: LayoutServerLoad = ({ locals }) => ({ language: locals.language });
