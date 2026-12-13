import type { DemandPricing, Rate, SimulatorSettings, SpaceType } from '../api/types';

/** The same activity-log wording as the API, for the demo backend. */

const TYPE_NAME: Record<SpaceType, string> = {
  STANDARD: 'Standard',
  EV: 'EV charging',
  ACCESSIBLE: 'Accessible',
};

function rupees(paise: number): string {
  return paise % 100 === 0 ? `₹${paise / 100}` : `₹${(paise / 100).toFixed(2)}`;
}

/** "Standard ₹60 → ₹75 an hour, ..." or empty when nothing changed. */
export function rateChanges(before: Rate[], updates: Rate[]): string {
  return updates
    .flatMap((u) => {
      const old = before.find((r) => r.spaceType === u.spaceType)?.paisePerHour;
      if (old === u.paisePerHour) return [];
      const from = old === undefined ? '' : `${rupees(old)} → `;
      return [`${TYPE_NAME[u.spaceType]} ${from}${rupees(u.paisePerHour)} an hour`];
    })
    .join(', ');
}

const DEMAND_FIELDS: [string, keyof Omit<DemandPricing, 'enabled'>][] = [
  ['quiet below', 'quietBelow'],
  ['quiet discount', 'quietDiscount'],
  ['busy from', 'busyFrom'],
  ['busy surcharge', 'busySurcharge'],
  ['nearly full from', 'fullFrom'],
  ['nearly full surcharge', 'fullSurcharge'],
];

/** "turned off" or "busy surcharge 20% → 25%, ..."; empty when nothing changed. */
export function demandChanges(before: DemandPricing, after: DemandPricing): string {
  if (before.enabled && !after.enabled) return 'turned off';
  const changes = before.enabled !== after.enabled ? ['turned on'] : [];
  for (const [name, key] of DEMAND_FIELDS) {
    if (before[key] !== after[key]) changes.push(`${name} ${before[key]}% → ${after[key]}%`);
  }
  return changes.join(', ');
}

/** "paused", "resumed at 2 events a second" or "2 → 5 events a second"; null if unchanged. */
export function simulatorChange(
  before: SimulatorSettings,
  after: SimulatorSettings,
): string | null {
  const speed = `${after.eventsPerSecond} events a second`;
  if (before.enabled && !after.enabled) return 'paused';
  if (!before.enabled && after.enabled) return `resumed at ${speed}`;
  if (after.enabled && before.eventsPerSecond !== after.eventsPerSecond)
    return `${before.eventsPerSecond} → ${speed}`;
  return null;
}
