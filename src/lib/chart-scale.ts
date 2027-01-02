import type { Cents } from './money.ts';

/** Under this a chart would blow small change up to a full bar. */
const LEAST: Cents = 10_000;

/**
 * The top of the scale for amounts up to `largest`: the next round amount, so that it can
 * stand at the chart. 1, 2 or 5 with zeros behind it; at least € 100.
 */
export function chartTop(largest: Cents): Cents {
	const wanted = Math.max(LEAST, largest);
	const unit = 10 ** Math.floor(Math.log10(wanted));
	return [1, 2, 5, 10].map((step) => step * unit).find((top) => top >= wanted)!;
}
