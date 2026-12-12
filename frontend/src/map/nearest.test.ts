import { space } from '../test/fixtures';
import { nearestFreeSpace } from './nearest';

describe('nearestFreeSpace', () => {
  const from = space(5, 'OCCUPIED'); // x = 304

  it('picks the closest FREE space, ignoring taken ones and itself', () => {
    const spaces = [
      space(1, 'FREE'),
      space(4, 'RESERVED'),
      from,
      space(6, 'OCCUPIED'),
      space(8, 'FREE'),
    ];
    // A01 is 4 spaces left, A08 is 3 spaces right: A08 is closer.
    expect(nearestFreeSpace(spaces, from)?.code).toBe('L1-A08');
  });

  it('returns null when nothing is free', () => {
    expect(nearestFreeSpace([from, space(6, 'OCCUPIED')], from)).toBeNull();
    expect(nearestFreeSpace(undefined, from)).toBeNull();
  });
});
