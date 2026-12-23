import { error } from '@sveltejs/kit';

/** A response the browser saves as a file under this name. */
export function download(
	body: ConstructorParameters<typeof Response>[0],
	type: string,
	fileName: string
): Response {
	return new Response(body, {
		headers: {
			'Content-Type': type,
			// The names Stuiver gives hold plain letters, digits, dashes and dots only.
			'Content-Disposition': `attachment; filename="${fileName}"`
		}
	});
}

/** The year asked for with `?year=`; anything else is a page that does not exist. */
export function askedYear(url: URL): number {
	const year = url.searchParams.get('year') ?? '';
	if (!/^[1-9]\d{3}$/.test(year)) error(404);
	return Number(year);
}
