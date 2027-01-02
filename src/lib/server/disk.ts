/** Why the server cannot store something. Each has its own words in nl.ts. */
export type DiskProblem = 'full' | 'readonly' | 'broken';

/** What is wrong with the disk when storing failed; undefined when it was another mistake. */
export function diskProblem(error: unknown): DiskProblem | undefined {
	const code = String((error as { code?: unknown } | null | undefined)?.code ?? '');
	if (/^(SQLITE_FULL|ENOSPC|EDQUOT)$/.test(code)) return 'full';
	if (/^(SQLITE_READONLY|SQLITE_CANTOPEN|EACCES$|EPERM$|EROFS$)/.test(code)) return 'readonly';
	if (/^(SQLITE_IOERR|EIO$)/.test(code)) return 'broken';
	return undefined;
}

/** The problem named in the address of a page, as `?disk=full`. */
export const askedDiskProblem = (url: URL): DiskProblem | undefined =>
	(['full', 'readonly', 'broken'] as const).find((known) => known === url.searchParams.get('disk'));
