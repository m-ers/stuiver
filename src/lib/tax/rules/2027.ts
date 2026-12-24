import { rules2026 } from './2026.ts';
import type { TaxRules } from './types.ts';

/**
 * The tax figures of 2027, provisional. On 23 December 2026 the Belastingdienst had no
 * pages yet for the mkb-winstvrijstelling and the zelfstandigenaftrek of 2027, so those
 * are left out. The VAT figures come from pages that name no year and were read as they
 * stood that day. Check all of it again once the figures of 2027 are published.
 */
export const rules2027: TaxRules = {
	year: 2027,
	status: 'provisional',
	vatRates: { high: 21, low: 9 },
	korTurnoverLimit: 2_000_000,
	vatCorrectionLimit: 100_000,
	profit: null,
	// To be checked at the source, as in 2026.ts; taken over from there.
	depreciation: rules2026.depreciation,
	simplifiedInvoiceLimit: rules2026.simplifiedInvoiceLimit,
	sources: {
		depreciation: rules2026.sources.depreciation,
		vatRates: rules2026.sources.vatRates,
		korTurnoverLimit: rules2026.sources.korTurnoverLimit,
		vatCorrectionLimit: rules2026.sources.vatCorrectionLimit,
		profit: null
	}
};
