import type { Level, Space } from '../api/types';

export const level: Level = {
  id: 1,
  garageId: 1,
  name: 'Level 1',
  floorNumber: 1,
  width: 1000,
  height: 640,
};

export function space(id: number, status: Space['status'], overrides: Partial<Space> = {}): Space {
  return {
    id,
    levelId: 1,
    code: `L1-A${String(id).padStart(2, '0')}`,
    x: 80 + (id - 1) * 56,
    y: 40,
    w: 52,
    h: 90,
    status,
    type: 'STANDARD',
    statusChangedAt: '2026-12-12T09:00:00.000Z',
    ...overrides,
  };
}
