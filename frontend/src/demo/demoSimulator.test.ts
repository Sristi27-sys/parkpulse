import type { Reservation } from '../api/types';
import { space } from '../test/fixtures';
import { nextAction, seededRandom } from './demoSimulator';
import { arrivalProbability, targetOccupancy } from './weighting';

const reservation = (id: number, spaceId: number): Reservation => ({
  id,
  spaceId,
  spaceCode: `L1-A${spaceId}`,
  levelId: 1,
  driverName: 'Asha',
  plate: 'UP16AB1234',
  startsAt: '2026-12-12T09:00:00.000Z',
  expiresAt: '2026-12-12T09:30:00.000Z',
  status: 'ACTIVE',
  movedFromCode: null,
  amountPaise: 2000,
  paymentStatus: 'UNPAID',
  receiptNumber: null,
  checkInCode: 'ABCD2345',
});

/** Always returns the same value, so every random choice is predictable. */
const always = (value: number) => () => value;

describe('weighting (mirrors the server)', () => {
  it('makes the rush hours busier than the night', () => {
    expect(targetOccupancy(9)).toBeGreaterThan(targetOccupancy(3));
    expect(targetOccupancy(18)).toBeGreaterThan(targetOccupancy(14));
  });

  it('pulls occupancy towards the target', () => {
    expect(arrivalProbability(0.5, 0.5)).toBe(0.5);
    expect(arrivalProbability(0.2, 0.8)).toBeGreaterThan(0.5);
    expect(arrivalProbability(0.9, 0.3)).toBeLessThan(0.5);
    expect(arrivalProbability(0, 1)).toBe(0.95);
  });
});

describe('nextAction', () => {
  const garage = [space(1, 'FREE'), space(2, 'FREE'), space(3, 'OCCUPIED'), space(4, 'RESERVED')];

  it('parks an arriving car in a FREE space', () => {
    const action = nextAction(garage, [], 9, always(0.1));
    expect(action).toEqual({ kind: 'arrive', spaceId: 1 });
  });

  it('never parks a random car in a RESERVED space', () => {
    const random = seededRandom(42);
    for (let i = 0; i < 500; i++) {
      const action = nextAction(garage, [reservation(7, 4)], i % 24, random);
      if (action.kind === 'arrive') expect([1, 2]).toContain(action.spaceId);
      if (action.kind === 'leave') expect(action.spaceId).toBe(3);
    }
  });

  it('lets the reserved car arrive for its reservation', () => {
    // first draw: arrival (0.1 < p); second draw: 0.1 < 25% -> the reserved car
    expect(nextAction(garage, [reservation(7, 4)], 9, always(0.1))).toEqual({
      kind: 'fulfil',
      reservationId: 7,
    });
  });

  it('sends cars away when the garage is fuller than the hour wants', () => {
    const full = [
      space(1, 'OCCUPIED'),
      space(2, 'OCCUPIED'),
      space(3, 'OCCUPIED'),
      space(4, 'FREE'),
    ];
    // 75% full at 03:00 (target 8%): a departure; the draw 0.5 picks the middle occupied space.
    expect(nextAction(full, [], 3, always(0.5))).toEqual({ kind: 'leave', spaceId: 2 });
  });

  it('does nothing when there is nowhere to go', () => {
    expect(nextAction([], [], 9, always(0.1))).toEqual({ kind: 'none' });
    expect(nextAction([space(1, 'RESERVED')], [], 9, always(0.1))).toEqual({ kind: 'none' });
  });

  it('is repeatable with a seed', () => {
    const run = () => {
      const random = seededRandom(7);
      return Array.from({ length: 20 }, () => nextAction(garage, [], 12, random));
    };
    expect(run()).toEqual(run());
  });
});
