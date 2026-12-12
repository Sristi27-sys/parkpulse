import type { Space } from '../api/types';

/**
 * Charger sessions are simulated from the bay sensor, like everything else here: when a car
 * arrives at an EV bay it starts charging at 7.4 kW (a typical AC wallbox), with a battery size and
 * starting charge that are fixed per visit, so every tab and the demo show the same session.
 */
export const CHARGER_KW = 7.4;

export type ChargerState = 'available' | 'reserved' | 'charging' | 'charged';

export interface ChargerStatus {
  state: ChargerState;
  /** Only while a car is plugged in. */
  session?: {
    percent: number;
    kwhDelivered: number;
    minutesToFull: number;
    batteryKwh: number;
  };
}

export function chargerStatus(space: Space, now: number): ChargerStatus | null {
  if (space.type !== 'EV') return null;
  if (space.status === 'FREE') return { state: 'available' };
  if (space.status === 'RESERVED') return { state: 'reserved' };
  const seed = hash(`${space.id}:${space.statusChangedAt}`);
  const batteryKwh = 40 + (seed % 36); // 40-75 kWh
  const startPercent = 15 + ((seed >>> 8) % 46); // 15-60%
  const hours = Math.max(0, now - Date.parse(space.statusChangedAt)) / 3_600_000;
  const needed = (batteryKwh * (100 - startPercent)) / 100;
  const kwhDelivered = Math.min(hours * CHARGER_KW, needed);
  const percent = Math.min(100, startPercent + (kwhDelivered / batteryKwh) * 100);
  const minutesToFull = Math.ceil(((needed - kwhDelivered) / CHARGER_KW) * 60);
  return {
    state: minutesToFull <= 0 ? 'charged' : 'charging',
    session: {
      percent: Math.floor(percent),
      kwhDelivered: Math.round(kwhDelivered * 10) / 10,
      minutesToFull: Math.max(0, minutesToFull),
      batteryKwh,
    },
  };
}

export function chargerLabel(status: ChargerStatus): string {
  switch (status.state) {
    case 'available':
      return 'Available';
    case 'reserved':
      return 'Reserved';
    case 'charged':
      return 'Charged, ready to go';
    case 'charging': {
      const s = status.session!;
      return `Charging ${s.percent}% · full in ${duration(s.minutesToFull)}`;
    }
  }
}

function duration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** FNV-1a: a stable 32-bit number from a string. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
