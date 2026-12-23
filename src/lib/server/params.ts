/**
 * Reads the id from an address such as /clients/12. Gives null for anything that is
 * not a plain positive number, so that odd addresses simply lead to "not found".
 */
export function parseId(value: string | null | undefined): number | null {
	return value && /^[1-9]\d{0,14}$/.test(value) ? Number(value) : null;
}

/**
 * The screen to go back to after saving, from "?back=". Only the screen of an invoice is
 * accepted, so that a link from elsewhere cannot send anyone to another address.
 */
export function returnPath(url: URL): string | null {
	const back = url.searchParams.get('back');
	return back && /^\/invoices\/[1-9]\d{0,14}$/.test(back) ? back : null;
}
