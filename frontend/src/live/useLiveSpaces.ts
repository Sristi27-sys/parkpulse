import { useEffect } from 'react';
import { patchSpace, replaceSummary } from '../api/liveCache';
import type { GarageSummary, SpaceUpdate } from '../api/types';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { demoBackend } from '../demo/demoBackend';
import { subscribeTopic } from './stompClient';

/**
 * Keeps the cached spaces of one level current: STOMP events in live mode, demo simulator events
 * in demo mode. Each event patches the RTK Query cache, so only the changed space re-renders.
 */
export function useLiveSpaces(levelId: number | undefined): void {
  const dispatch = useAppDispatch();
  const mode = useAppSelector((s) => s.connection.mode);

  useEffect(() => {
    if (levelId === undefined) return;
    const apply = (update: SpaceUpdate) => void dispatch(patchSpace(levelId, update));
    if (mode === 'live') {
      return subscribeTopic(`/topic/levels/${levelId}/spaces`, (body) =>
        apply(body as SpaceUpdate),
      );
    }
    if (mode === 'demo') {
      return demoBackend.onSpaceUpdate((eventLevelId, update) => {
        if (eventLevelId === levelId) apply(update);
      });
    }
    return undefined;
  }, [mode, levelId, dispatch]);
}

/** Keeps the cached garage summary current (pushed at most once per second). */
export function useLiveSummary(garageId: number): void {
  const dispatch = useAppDispatch();
  const mode = useAppSelector((s) => s.connection.mode);

  useEffect(() => {
    const apply = (summary: GarageSummary) => void dispatch(replaceSummary(summary));
    if (mode === 'live') {
      return subscribeTopic(`/topic/garages/${garageId}/summary`, (body) =>
        apply(body as GarageSummary),
      );
    }
    if (mode === 'demo') return demoBackend.onSummary(garageId, apply);
    return undefined;
  }, [mode, garageId, dispatch]);
}
