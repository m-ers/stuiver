/** Which build of Stuiver is running. Filled in when the app is built (see vite.config.ts). */
export type BuildInfo = {
	/** For example "0.1.0" on a release, "0.1.0+3" three commits later, "0.1.0-dev" before any release. */
	version: string;
	/** Short git commit, or empty when unknown. */
	commit: string;
	/** Moment of building, as an ISO date. */
	builtAt: string;
};

/**
 * Turns the output of `git describe --tags --match "v[0-9]*" --long` into a version.
 * - "v0.2.0-0-gabc1234" is exactly release 0.2.0 and gives "0.2.0".
 * - "v0.2.0-3-gabc1234" is three commits after that release and gives "0.2.0+3".
 * - Without a release tag the version from package.json is used, marked as not released.
 */
export function versionFromGit(describe: string, packageVersion: string): string {
	const match = /^v(.+)-(\d+)-g[0-9a-f]+$/.exec(describe.trim());
	if (!match) return `${packageVersion}-dev`;
	const [, tag, distance] = match;
	return distance === '0' ? `${tag}` : `${tag}+${distance}`;
}
