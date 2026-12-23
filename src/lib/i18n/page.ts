import { page } from '$app/state';
import { DEFAULT_LANGUAGE, texts, type Texts } from './index.ts';

/**
 * The texts in the language of the page that is being shown. Use it in a component as
 * `const t = $derived(pageTexts())`. An error page can appear before the language is
 * known; it then uses the default language.
 */
export const pageTexts = (): Texts => texts(page.data.language ?? DEFAULT_LANGUAGE);
