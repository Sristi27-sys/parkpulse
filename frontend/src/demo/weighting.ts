// Mirrors backend com.parkpulse.simulator.SimulatorWeighting so demo mode behaves like the server.

/** Target share of spaces in use for each garage-local hour, 0-23. */
const TARGET_BY_HOUR = [
  0.12,
  0.1,
  0.08,
  0.08,
  0.08,
  0.1, // 00-05 night
  0.2,
  0.38,
  0.62, // 06-08 morning build-up
  0.85,
  0.9,
  0.85, // 09-11 morning rush
  0.7,
  0.66,
  0.64,
  0.66,
  0.72, // 12-16 midday
  0.88,
  0.93,
  0.93,
  0.86, // 17-20 evening rush
  0.55,
  0.32,
  0.18, // 21-23 winding down
] as const;

const PULL = 2.5;

export function targetOccupancy(hour: number): number {
  const target = TARGET_BY_HOUR[hour];
  if (target === undefined) throw new RangeError(`hour must be 0-23, was ${hour}`);
  return target;
}

/** Probability the next event is an arrival: 0.5 at target, more below it, less above it. */
export function arrivalProbability(current: number, target: number): number {
  return Math.min(0.95, Math.max(0.05, 0.5 + (target - current) * PULL));
}
