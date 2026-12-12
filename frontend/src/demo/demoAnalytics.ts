import type { HourlyOccupancy, HourPoint, Level, OccupancySeries } from '../api/types';
import { GARAGE_TIME_ZONE } from '../config';
import { seededRandom } from './demoSimulator';
import { garageHourStart } from './time';
import { targetOccupancy } from './weighting';

/**
 * Plausible hourly occupancy for demo mode: the simulator's target curve with a little
 * deterministic noise per (date, level, hour), so the same day always looks the same.
 */
export function demoHourly(
  garageId: number,
  levels: readonly Level[],
  date: string,
  now: Date,
): HourlyOccupancy {
  const perLevel = levels.map((level) => {
    const values = Array.from({ length: 24 }, (_, hour) => {
      if (garageHourStart(date, hour) >= now) return null;
      const noise = seededRandom(hash(`${date}:${level.id}:${hour}`))();
      return round1(Math.min(100, targetOccupancy(hour) * 100 * (0.82 + 0.18 * noise)));
    });
    return series(level.id, level.name, values);
  });

  const overallValues = Array.from({ length: 24 }, (_, hour) => {
    const values = perLevel.map((s) => s.hours[hour]?.occupancyPercent ?? null);
    if (values.length === 0 || values.some((v) => v === null)) return null;
    return round1((values as number[]).reduce((a, b) => a + b, 0) / values.length);
  });

  return {
    garageId,
    date,
    timezone: GARAGE_TIME_ZONE,
    overall: series(null, 'All levels', overallValues),
    levels: perLevel,
  };
}

function series(levelId: number | null, name: string, values: (number | null)[]): OccupancySeries {
  const hours: HourPoint[] = values.map((occupancyPercent, hour) => ({ hour, occupancyPercent }));
  let peak: HourPoint | null = null;
  for (const point of hours) {
    if (
      point.occupancyPercent !== null &&
      (peak === null || point.occupancyPercent > (peak.occupancyPercent ?? 0))
    ) {
      peak = point;
    }
  }
  return { levelId, name, hours, peak };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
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
