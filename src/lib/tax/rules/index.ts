import { rules2026 } from './2026.ts';
import { rules2027 } from './2027.ts';
import type { TaxRules } from './types.ts';

export type { ProfitRules, Source, TaxRules } from './types.ts';

// One file per year. A new year gets its own file, with every figure checked at its source.
const byYear = new Map<number, TaxRules>(
	[rules2026, rules2027].map((rules) => [rules.year, rules])
);

/** The years Stuiver can calculate for. */
export const RULE_YEARS: readonly number[] = [...byYear.keys()];

export const hasRules = (year: number): boolean => byYear.has(year);

/**
 * The tax figures of a year. A year without figures is refused: calculating with the
 * figures of another year would give amounts that look right and are not.
 */
export function rulesFor(year: number): TaxRules {
	const rules = byYear.get(year);
	if (!rules) throw new RangeError(`No tax rules for the year ${year}`);
	return rules;
}
