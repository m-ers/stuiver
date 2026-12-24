/** Without capitals and accents, so "cafe" finds "Café". */
export const plainText = (text: string) =>
	text
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase()
		.trim();
