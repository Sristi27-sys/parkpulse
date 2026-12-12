import type { Level, Space } from '../api/types';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LaneLayout {
  /** Driving lanes between rows of spaces. */
  horizontal: Rect[];
  /** The entry lane along the west edge, if the spaces leave room for one. */
  entry: Rect | null;
}

/** Gaps at least this tall between rows are drawn as driving lanes (rows parked back to back have none). */
const MIN_LANE = 40;

/**
 * Lanes are not stored in the API; they are the gaps between rows of spaces. Rows are spaces
 * sharing a y coordinate; sorting them and measuring the gaps gives the lanes, which fit any layout.
 */
export function computeLanes(level: Level, spaces: readonly Space[]): LaneLayout {
  if (spaces.length === 0) return { horizontal: [], entry: null };

  const rows = new Map<number, number>(); // y -> bottom edge of the row
  for (const s of spaces) rows.set(s.y, Math.max(rows.get(s.y) ?? 0, s.y + s.h));
  const sorted = [...rows.entries()].sort(([a], [b]) => a - b);

  const minX = Math.min(...spaces.map((s) => s.x));
  const maxX = Math.max(...spaces.map((s) => s.x + s.w));
  const laneLeft = minX >= MIN_LANE ? 0 : minX;
  const laneRight = Math.min(level.width, maxX + 20);

  const horizontal: Rect[] = [];
  for (let i = 0; i + 1 < sorted.length; i++) {
    const [, bottom] = sorted[i] as [number, number];
    const [nextTop] = sorted[i + 1] as [number, number];
    if (nextTop - bottom >= MIN_LANE) {
      horizontal.push({ x: laneLeft, y: bottom, w: laneRight - laneLeft, h: nextTop - bottom });
    }
  }

  const entry = minX >= MIN_LANE ? { x: 0, y: 0, w: minX - 10, h: level.height } : null;
  return { horizontal, entry };
}
