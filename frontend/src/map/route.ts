import type { Level, Space } from '../api/types';
import type { LaneLayout, Rect } from './lanes';

/** A drive from the entrance to a space: the path to draw and spoken-style directions. */
export interface Route {
  spaceId: number;
  /** Polyline in map units, flattened for Konva: x0, y0, x1, y1, ... */
  points: number[];
  steps: string[];
  /** Rounded to 5 m. */
  metres: number;
}

/** A bay is 52 map units wide and a real bay is about 2.5 m, so one unit is about 4.8 cm. */
export const METRES_PER_UNIT = 2.5 / 52;

const ENTRY_BELOW_LABEL = 24;
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];

/**
 * Entrance → down the entry lane → along the aisle the space opens onto → into the space. The
 * aisle is the lane nearest the space (rows parked back to back open onto opposite aisles).
 * Returns null when the level has no aisle to drive along.
 */
export function routeTo(level: Level, lanes: LaneLayout, space: Space): Route | null {
  const aisles = [...lanes.horizontal].sort((a, b) => a.y - b.y);
  if (aisles.length === 0) return null;
  const aisle = aisles.reduce((best, lane) => (gap(space, lane) < gap(space, best) ? lane : best));
  const index = aisles.indexOf(aisle);
  const aisleY = aisle.y + aisle.h / 2;
  const spaceAbove = space.y + space.h <= aisle.y + aisle.h / 2;
  const doorY = spaceAbove ? space.y + space.h : space.y;
  const spaceX = space.x + space.w / 2;

  const startX = lanes.entry ? lanes.entry.x + lanes.entry.w / 2 : aisle.x;
  // Just below the ENTRY label, which sits at mid-height.
  const startY = lanes.entry ? level.height / 2 + ENTRY_BELOW_LABEL : aisleY;
  const points = lanes.entry
    ? [startX, startY, startX, aisleY, spaceX, aisleY, spaceX, doorY]
    : [startX, aisleY, spaceX, aisleY, spaceX, doorY];

  const along = Math.abs(spaceX - startX);
  const total = Math.abs(aisleY - startY) + along + Math.abs(doorY - aisleY);
  const steps: string[] = [];
  if (level.floorNumber > 1) steps.push(`Take the ramp up to ${level.name}.`);
  steps.push(
    lanes.entry
      ? `From the entrance, follow the entry lane to the ${ordinal(index)} aisle and turn right.`
      : `From the entrance, drive into the ${ordinal(index)} aisle.`,
  );
  steps.push(`Drive about ${roundTo5(along * METRES_PER_UNIT)} m along the aisle.`);
  steps.push(`${space.code} is on your ${spaceAbove ? 'left' : 'right'}.`);

  return { spaceId: space.id, points, steps, metres: roundTo5(total * METRES_PER_UNIT) };
}

/** Vertical distance between a space and a lane (0 when they touch). */
function gap(space: Space, lane: Rect): number {
  if (space.y + space.h <= lane.y) return lane.y - (space.y + space.h);
  if (space.y >= lane.y + lane.h) return space.y - (lane.y + lane.h);
  return 0;
}

function ordinal(index: number): string {
  return ORDINALS[index] ?? `${index + 1}th`;
}

function roundTo5(metres: number): number {
  return Math.max(5, Math.round(metres / 5) * 5);
}
