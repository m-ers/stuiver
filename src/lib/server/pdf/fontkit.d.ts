// The font library that comes with pdfkit has no types of its own. This describes the
// little of it that Stuiver uses.
declare module 'fontkit' {
	export function create(buffer: Uint8Array): {
		hasGlyphForCodePoint(codePoint: number): boolean;
	};
}
