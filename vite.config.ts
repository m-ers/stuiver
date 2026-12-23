import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';
import pkg from './package.json' with { type: 'json' };
import { versionFromGit, type BuildInfo } from './src/lib/build-info.ts';

function git(...args: string[]): string {
	try {
		return execFileSync('git', args, {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		}).trim();
	} catch {
		return '';
	}
}

/**
 * The version shown under Settings comes from git: the release tag, the commit and the
 * moment of building. A container build has no git folder, so there the same three
 * values come in through STUIVER_GIT_DESCRIBE, STUIVER_COMMIT and STUIVER_BUILD_DATE
 * (see Dockerfile and .github/workflows/ci.yml).
 */
function buildInfo(): BuildInfo {
	const describe =
		process.env.STUIVER_GIT_DESCRIBE || git('describe', '--tags', '--match', 'v[0-9]*', '--long');
	let commit = process.env.STUIVER_COMMIT || '';
	if (!commit) {
		commit = git('rev-parse', '--short', 'HEAD');
		// Built from files that differ from that commit.
		if (commit && git('status', '--porcelain') !== '') commit += '-dirty';
	}
	return {
		version: versionFromGit(describe, pkg.version),
		commit,
		builtAt: process.env.STUIVER_BUILD_DATE || new Date().toISOString()
	};
}

export default defineConfig({
	define: {
		__BUILD_INFO__: JSON.stringify(buildInfo())
	},
	plugins: [
		sveltekit({
			adapter: adapter(),
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:', 'blob:'],
					// The PDF of a receipt is shown on its own page; blob: is one just picked.
					'frame-src': ['self', 'blob:'],
					'font-src': ['self'],
					'connect-src': ['self'],
					'form-action': ['self'],
					'base-uri': ['self'],
					'object-src': ['none'],
					'frame-ancestors': ['none']
				}
			}
		})
	],
	test: {
		include: ['src/**/*.test.ts'],
		environment: 'node'
	}
});
