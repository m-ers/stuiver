import { listClients } from '#lib/server/clients.ts';
import { getDb } from '#lib/server/db.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
	clients: listClients(getDb()).map(({ id, name, city }) => ({ id, name, city }))
});
