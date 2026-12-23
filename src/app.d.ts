import type { BuildInfo } from '#lib/build-info.ts';
import type { Language } from '#lib/i18n/index.ts';

declare global {
	/** Version, commit and build moment, filled in when the app is built. */
	const __BUILD_INFO__: BuildInfo;

	namespace App {
		interface Locals {
			/** True when this browser holds a valid session cookie. */
			signedIn: boolean;
			/** The language the texts are shown in. */
			language: Language;
		}
		interface PageData {
			language: Language;
		}
	}
}

export {};
