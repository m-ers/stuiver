import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// Where the contacts were before they were called that: old links and bookmarks keep working.
export const fallback: RequestHandler = ({ params, url }) => {
	const rest = params.rest.split('/').filter(Boolean).map(encodeURIComponent);
	redirect(308, `${['/contacts', ...rest].join('/')}${url.search}`);
};
