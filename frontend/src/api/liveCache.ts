import { parkpulseApi } from './parkpulseApi';
import type { GarageSummary, Space, SpaceUpdate } from './types';

/**
 * Applies one live event to a cached list of spaces, in place (it runs inside an Immer draft).
 * Only the matching space object changes, so React.memo'd shapes for the other spaces keep their
 * props and do not re-render. Events older than what we already show are ignored.
 */
export function applySpaceUpdate(spaces: Space[], update: SpaceUpdate): void {
  const space = spaces.find((s) => s.id === update.spaceId);
  if (!space) return;
  if (Date.parse(update.at) < Date.parse(space.statusChangedAt)) return;
  if (space.status === update.status && space.statusChangedAt === update.at) return;
  space.status = update.status;
  space.statusChangedAt = update.at;
}

/** Thunk that patches the RTK Query cache for a level's spaces (no refetch). */
export const patchSpace = (levelId: number, update: SpaceUpdate) =>
  parkpulseApi.util.updateQueryData('getSpaces', levelId, (draft) =>
    applySpaceUpdate(draft, update),
  );

/** Thunk that replaces the cached garage summary with a pushed one. */
export const replaceSummary = (summary: GarageSummary) =>
  parkpulseApi.util.updateQueryData('getSummary', summary.garageId, () => summary);
