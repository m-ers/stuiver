import { error } from '@sveltejs/kit';
import { getDraftReceipt } from '#lib/server/cost-drafts.ts';
import { getDb } from '#lib/server/db.ts';
import { parseId } from '#lib/server/params.ts';
import type { RequestHandler } from './$types';

/** The photo or PDF that was kept with a draft, shown in the browser. */
export const GET: RequestHandler = ({ params }) => {
	const id = parseId(params.id);
	const receipt = id === null ? undefined : getDraftReceipt(getDb(), id);
	if (!receipt) error(404);

	const { name, type, content } = receipt;
	// A name for old browsers without odd characters, and the full name for the rest.
	const plainName = name.replace(/[^\x20-\x7e]|["\\]/g, '_');
	return new Response(new Uint8Array(content), {
		headers: {
			// The type was read from the file itself when it came in; nothing else is shown.
			'Content-Type': type,
			'Content-Length': String(content.length),
			'Content-Disposition': `inline; filename="${plainName}"; filename*=UTF-8''${encodeURIComponent(name)}`,
			'X-Content-Type-Options': 'nosniff',
			'Cache-Control': 'private, no-cache'
		}
	});
};
