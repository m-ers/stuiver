import { describe, expect, it } from 'vitest';
import { versionFromGit } from './build-info.ts';

describe('versionFromGit', () => {
	it('uses the tag for a build made exactly on a release', () => {
		expect(versionFromGit('v0.2.0-0-gabc1234', '0.1.0')).toBe('0.2.0');
		expect(versionFromGit('v1.10.3-0-g0123abc\n', '0.1.0')).toBe('1.10.3');
	});

	it('counts the commits since the last release', () => {
		expect(versionFromGit('v0.2.0-3-gabc1234', '0.1.0')).toBe('0.2.0+3');
		expect(versionFromGit('v1.0.0-rc.1-12-gabc1234', '0.1.0')).toBe('1.0.0-rc.1+12');
	});

	it('falls back to package.json, marked as unreleased, when there is no release tag', () => {
		expect(versionFromGit('', '0.1.0')).toBe('0.1.0-dev');
		expect(versionFromGit('abc1234', '0.1.0')).toBe('0.1.0-dev');
	});
});
