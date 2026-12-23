/**
 * Reads the id from an address such as /clients/12. Gives null for anything that is
 * not a plain positive number, so that odd addresses simply lead to "not found".
 */
export function parseId(value: string | null | undefined): number | null {
	return value && /^[1-9]\d{0,14}$/.test(value) ? Number(value) : null;
}
