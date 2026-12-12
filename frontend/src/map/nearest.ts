import type { Space } from '../api/types';

/** The FREE space closest to `from` (centre to centre), or null if none is free. */
export function nearestFreeSpace(spaces: readonly Space[] | undefined, from: Space): Space | null {
  let best: Space | null = null;
  let bestDistance = Infinity;
  const cx = from.x + from.w / 2;
  const cy = from.y + from.h / 2;
  for (const s of spaces ?? []) {
    if (s.id === from.id || s.status !== 'FREE') continue;
    const d = Math.hypot(s.x + s.w / 2 - cx, s.y + s.h / 2 - cy);
    if (d < bestDistance) {
      best = s;
      bestDistance = d;
    }
  }
  return best;
}
