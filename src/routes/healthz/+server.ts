import { getDb } from '#lib/server/db.ts';
import type { RequestHandler } from './$types';

/** Lets Docker see whether Stuiver is running and can reach its database. */
export const GET: RequestHandler = () => {
	getDb().prepare('SELECT 1').get();
	return new Response('ok', { headers: { 'Cache-Control': 'no-store' } });
};
