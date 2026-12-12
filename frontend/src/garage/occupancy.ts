import type { StatusCounts } from '../api/types';

export type Availability = 'plenty' | 'filling' | 'full';

/** How easy it is to find a space: plenty above 30% free, filling above 10%, otherwise full. */
export function availability(counts: StatusCounts | undefined): Availability | undefined {
  if (!counts || counts.total === 0) return undefined;
  const free = counts.free / counts.total;
  return free > 0.3 ? 'plenty' : free > 0.1 ? 'filling' : 'full';
}

export const availabilityLabels: Record<Availability, string> = {
  plenty: 'Plenty of space',
  filling: 'Filling up',
  full: 'Nearly full',
};

export const availabilityColors: Record<Availability, 'success' | 'warning' | 'error'> = {
  plenty: 'success',
  filling: 'warning',
  full: 'error',
};
