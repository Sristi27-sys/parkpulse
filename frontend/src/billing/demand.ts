import type { DemandAdjustment, DemandPricing, DemandTier, Quote } from '../api/types';
import { rupees } from '../format';

/** What new garages start with; the same as the API's default. */
export const DEFAULT_DEMAND_PRICING: DemandPricing = {
  enabled: true,
  quietBelow: 30,
  quietDiscount: 10,
  busyFrom: 70,
  busySurcharge: 20,
  fullFrom: 90,
  fullSurcharge: 40,
};

export const NO_ADJUSTMENT: DemandAdjustment = { tier: 'NORMAL', percent: 0 };

/** An hourly rate changed by `percent` (negative is cheaper), to the nearest paisa, as the API. */
export function adjust(paisePerHour: number, percent: number): number {
  return Math.floor((paisePerHour * (100 + percent) + 50) / 100);
}

/** The tier at some occupancy, as the API's DemandPricing.at. */
export function demandAt(rule: DemandPricing, occupancyPercent: number): DemandAdjustment {
  if (!rule.enabled) return NO_ADJUSTMENT;
  if (occupancyPercent >= rule.fullFrom) return { tier: 'FULL', percent: rule.fullSurcharge };
  if (occupancyPercent >= rule.busyFrom) return { tier: 'BUSY', percent: rule.busySurcharge };
  if (occupancyPercent < rule.quietBelow) return { tier: 'QUIET', percent: -rule.quietDiscount };
  return NO_ADJUSTMENT;
}

const whole = (n: number) => Number.isInteger(n);

/** The rules that keep the tiers in order, field by field; the same ones the API enforces. */
export function demandProblems(rule: DemandPricing): Partial<Record<keyof DemandPricing, string>> {
  const p: Partial<Record<keyof DemandPricing, string>> = {};
  const { quietBelow, quietDiscount, busyFrom, busySurcharge, fullFrom, fullSurcharge } = rule;
  if (![quietBelow, quietDiscount, busyFrom, busySurcharge, fullFrom, fullSurcharge].every(whole)) {
    for (const key of [
      'quietBelow',
      'quietDiscount',
      'busyFrom',
      'busySurcharge',
      'fullFrom',
      'fullSurcharge',
    ] as const) {
      if (!whole(rule[key])) p[key] = 'a whole number';
    }
    return p;
  }
  if (quietBelow < 1 || quietBelow >= busyFrom) p.quietBelow = 'from 1, below busy';
  if (busyFrom >= fullFrom) p.busyFrom = 'below full';
  if (fullFrom > 100) p.fullFrom = 'at most 100';
  if (quietDiscount < 0 || quietDiscount > 50) p.quietDiscount = '0 to 50';
  if (busySurcharge < 0 || busySurcharge > 100) p.busySurcharge = '0 to 100';
  if (fullSurcharge < busySurcharge || fullSurcharge > 100)
    p.fullSurcharge = 'busy surcharge to 100';
  return p;
}

const TIER_WORD: Record<DemandTier, string> = {
  QUIET: 'Quiet',
  NORMAL: 'Normal',
  BUSY: 'Busy',
  FULL: 'Nearly full',
};

export function tierLabel(tier: DemandTier): string {
  return TIER_WORD[tier];
}

/**
 * One line on why the price moved, or null at the normal rate. `later` says whether the quote is
 * for a booking that starts later (so the occupancy is a forecast).
 */
export function demandNote(quote: Quote, later: boolean): string | null {
  if (quote.adjustmentPercent === 0) return null;
  const full = Math.round(quote.demandPercent);
  const when = later ? `expected ${full}% full then` : `${full}% full now`;
  const change =
    quote.adjustmentPercent < 0
      ? `${-quote.adjustmentPercent}% off`
      : `+${quote.adjustmentPercent}%`;
  return `${TIER_WORD[quote.demandTier]} (${when}): ${change} on the usual ${rupees(quote.basePaisePerHour)}/h`;
}
