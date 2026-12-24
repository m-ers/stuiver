/** Without capitals and accents, so "cafe" finds "Café". */
export const plainText = (text: string) =>
	text
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase()
		.trim();

/**
 * What two spellings of one name have in common: capitals, accents and spaces around and
 * between the words make no difference.
 */
export const nameKey = (name: string) =>
	name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
