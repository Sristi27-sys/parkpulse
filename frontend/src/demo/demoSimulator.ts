import type { Reservation, Space } from '../api/types';
import { arrivalProbability, targetOccupancy } from './weighting';

/** Share of arrivals that are a reserved car turning up, while any reservation is active (as on the server). */
export const RESERVED_ARRIVAL_SHARE = 0.25;

/**
 * A driver who has just reserved still has to drive here, so their car cannot arrive for the first
 * 5 minutes (as on the server). Without this, a new reservation flips to OCCUPIED within a second.
 */
export const RESERVED_CAR_MIN_DRIVE_MS = 5 * 60_000;

export type SimulatorAction =
  | { kind: 'arrive'; spaceId: number }
  | { kind: 'fulfil'; reservationId: number }
  | { kind: 'leave'; spaceId: number }
  | { kind: 'none' };

/** Returns a number in [0, 1). Injected so tests can be deterministic. */
export type Random = () => number;

/**
 * Decides the next sensor event. Pure: it only reads the current spaces and reservations.
 * Random cars only park in FREE spaces; a RESERVED space is only taken by its reserved car.
 */
export function nextAction(
  spaces: readonly Space[],
  activeReservations: readonly Reservation[],
  hour: number,
  random: Random,
): SimulatorAction {
  if (spaces.length === 0) return { kind: 'none' };
  const inUse = spaces.filter((s) => s.status !== 'FREE').length;
  const pArrive = arrivalProbability(inUse / spaces.length, targetOccupancy(hour));

  if (random() < pArrive) {
    if (activeReservations.length > 0 && random() < RESERVED_ARRIVAL_SHARE) {
      return { kind: 'fulfil', reservationId: pick(activeReservations, random).id };
    }
    const free = spaces.filter((s) => s.status === 'FREE');
    return free.length > 0 ? { kind: 'arrive', spaceId: pick(free, random).id } : { kind: 'none' };
  }
  const occupied = spaces.filter((s) => s.status === 'OCCUPIED');
  return occupied.length > 0
    ? { kind: 'leave', spaceId: pick(occupied, random).id }
    : { kind: 'none' };
}

function pick<T>(items: readonly T[], random: Random): T {
  return items[Math.min(items.length - 1, Math.floor(random() * items.length))] as T;
}

/** Small seeded PRNG (mulberry32) for repeatable demo analytics and tests. */
export function seededRandom(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
