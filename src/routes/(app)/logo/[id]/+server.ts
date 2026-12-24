import { error } from '@sveltejs/kit';
import { getDb } from '#lib/server/db.ts';
import { getLogo } from '#lib/server/logo.ts';
import { parseId } from '#lib/server/params.ts';
import type { RequestHandler } from './$types';

/** A logo of the business, as shown on an invoice. */
export const GET: RequestHandler = ({ params }) => {
	const id = parseId(params.id);
	const logo = id === null ? undefined : getLogo(getDb(), id);
	if (!logo) error(404);
	return new Response(new Uint8Array(logo.content), {
		headers: {
			// Read from the file itself when it came in.
			'Content-Type': logo.type,
			'Content-Length': String(logo.content.length),
			'X-Content-Type-Options': 'nosniff',
			'Cache-Control': 'private, no-cache'
		}
	});
};
