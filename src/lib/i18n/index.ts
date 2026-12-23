import { nl } from './nl.ts';

/** Every language offers the same texts as Dutch, the first language. */
export type Texts = typeof nl;

/** The languages Stuiver can be shown in. A new one has to offer every text. */
export const LANGUAGES = { nl } satisfies Record<string, Texts>;
export type Language = keyof typeof LANGUAGES;

export const DEFAULT_LANGUAGE: Language = 'nl';

export const texts = (language: Language): Texts => LANGUAGES[language];
