/** What may be kept as a logo. An SVG is turned into a PNG in the browser before it is sent. */
export const LOGO_TYPES = ['image/png', 'image/jpeg'] as const;
export type LogoType = (typeof LOGO_TYPES)[number];

export const MAX_LOGO_BYTES = 1024 * 1024;
/** Pixels along either side. */
export const MAX_LOGO_SIDE = 2000;

/*
  How large the logo is printed. Sizes are a percentage of the standard one: the largest that
  fits 180 by 48 points. However large it is chosen, it stays within 250 by 84 points: left of
  the business details, and low enough that the client still stands near the top of the page.
  The invoice PDF and the invoice on screen both draw it from `logoBox`.
*/
const STANDARD_BOX = { width: 180, height: 48 };
const LARGEST_BOX = { width: 250, height: 84 };
export const LOGO_SIZE = { min: 50, max: 175, standard: 100 };

/** The box in points that the logo is fitted into without being stretched. */
export const logoBox = (size: number) => ({
	width: Math.min((STANDARD_BOX.width * size) / 100, LARGEST_BOX.width),
	height: Math.min((STANDARD_BOX.height * size) / 100, LARGEST_BOX.height)
});

/**
 * The size from which a logo of this shape grows no further: the end of its slider. A wide
 * logo reaches the largest width sooner than a square one reaches the largest height.
 */
export function largestSize(width: number, height: number): number {
	const fit = (box: { width: number; height: number }) =>
		Math.min(box.width / width, box.height / height);
	return Math.min(LOGO_SIZE.max, Math.floor((100 * fit(LARGEST_BOX)) / fit(STANDARD_BOX)));
}

/** A size as it came from a form. */
export function parseLogoSize(value: unknown): number {
	const size = typeof value === 'string' && value !== '' ? Math.round(Number(value)) : NaN;
	if (!Number.isFinite(size)) return LOGO_SIZE.standard;
	return Math.min(LOGO_SIZE.max, Math.max(LOGO_SIZE.min, size));
}

export type LogoProblem = 'wrong-type' | 'too-large' | 'too-many-pixels' | 'broken';
