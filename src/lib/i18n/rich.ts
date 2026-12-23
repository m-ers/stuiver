/**
 * A sentence with pieces that are shown as code, such as an address or a file name.
 * A translation decides the order of the pieces; Rich.svelte shows them.
 */
export type Rich = (string | { code: string })[];

export const code = (text: string) => ({ code: text });
