import type { BusyHours } from '../api/types';

/** One blue, light to dark: on a light surface the quietest hours recede, on dark they sink. */
export const RAMP = ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'];

export function rampIndex(percent: number): number {
  return Math.min(RAMP.length - 1, Math.floor((percent / 100) * RAMP.length));
}

export function hourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

export type Cell = BusyHours['cells'][number];

/** The busiest weekday hour, or undefined with no data. */
export function busiest(cells: Cell[]): (Cell & { percent: number }) | undefined {
  return cells.reduce<(Cell & { percent: number }) | undefined>(
    (top, c) =>
      c.percent !== null && c.percent > (top?.percent ?? -1) ? { ...c, percent: c.percent } : top,
    undefined,
  );
}
