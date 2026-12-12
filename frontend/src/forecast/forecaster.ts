/**
 * The API's OccupancyForecaster, for demo mode: for each coming hour, last week's average at that
 * hour (low and high give the range), shifted by how far today differs from the usual right now,
 * a shift that fades by 0.7 per hour ahead.
 */
export const CARRY_OVER = 0.7;

export interface ForecastPoint {
  hour: number;
  percent: number;
  low: number;
  high: number;
}

export function forecast(
  history: (number | null)[][],
  currentHour: number,
  currentPercent: number,
  hours: number,
): ForecastPoint[] {
  const stats = Array.from({ length: 24 }, (_, hour) => {
    const values = history
      .map((day) => day[hour])
      .filter((v): v is number => v !== null && v !== undefined);
    if (values.length === 0) return null;
    return {
      mean: values.reduce((a, b) => a + b, 0) / values.length,
      low: Math.min(...values),
      high: Math.max(...values),
    };
  });
  const usualNow = stats[currentHour];
  const shift = usualNow ? currentPercent - usualNow.mean : 0;

  return Array.from({ length: hours }, (_, i) => {
    const k = i + 1;
    const hour = (currentHour + k) % 24;
    const usual = stats[hour];
    if (!usual) {
      const now = round1(clamp(currentPercent));
      return { hour, percent: now, low: now, high: now };
    }
    const carried = shift * CARRY_OVER ** k;
    const percent = clamp(usual.mean + carried);
    return {
      hour,
      percent: round1(percent),
      low: round1(Math.min(clamp(usual.low + carried), percent)),
      high: round1(Math.max(clamp(usual.high + carried), percent)),
    };
  });
}

/** The busiest coming hour, for "busiest around 18:00" hints. */
export function busiest<T extends { percent: number }>(points: readonly T[]): T | undefined {
  return points.reduce<T | undefined>(
    (best, p) => (!best || p.percent > best.percent ? p : best),
    undefined,
  );
}

function clamp(percent: number): number {
  return Math.max(0, Math.min(100, percent));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
