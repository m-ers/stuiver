/**
 * What a form holds, as text to compare with later: whether something was typed, chosen,
 * picked or moved since. A file counts by its name and size.
 */
export const contentOf = (form: FormData): string =>
	JSON.stringify(
		[...form].map(([name, value]) => [
			name,
			typeof value === 'string' ? value : [value.name, value.size]
		])
	);
