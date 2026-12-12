import { GARAGE_TIME_ZONE } from '../config';

// Asia/Kolkata has no daylight saving: a fixed UTC+05:30 offset is exact.
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

const hourFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: GARAGE_TIME_ZONE,
  hour: '2-digit',
  hourCycle: 'h23',
});
const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: GARAGE_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Hour of day (0-23) in the garage's time zone. */
export function garageHour(at: Date): number {
  return Number(hourFormat.format(at));
}

/** YYYY-MM-DD in the garage's time zone. */
export function garageDate(at: Date): string {
  return dateFormat.format(at);
}

/** The instant a garage-local hour starts, e.g. ("2026-12-12", 9) -> 03:30Z. */
export function garageHourStart(isoDate: string, hour: number): Date {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d, hour) - IST_OFFSET_MS);
}

export function shiftDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
