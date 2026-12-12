import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AppNotification } from '../api/types';

/** A taken space someone wants to hear about the moment it frees up. */
export interface WatchedSpace {
  spaceId: number;
  levelId: number;
  code: string;
}

/**
 * Space watches and the alerts they raise. They live in the browser, so guests can use them too;
 * local alerts get negative ids so they never clash with the API's.
 */
export interface WatchState {
  watches: WatchedSpace[];
  alerts: AppNotification[];
  nextId: number;
}

const STORAGE_KEY = 'parkpulse.watches';
const MAX_WATCHES = 10;
const MAX_ALERTS = 20;

export const emptyWatchState = (): WatchState => ({ watches: [], alerts: [], nextId: 1 });

export function loadWatchState(): WatchState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyWatchState();
    const saved = JSON.parse(raw) as Partial<WatchState>;
    return {
      watches: Array.isArray(saved.watches) ? saved.watches.slice(0, MAX_WATCHES) : [],
      alerts: Array.isArray(saved.alerts) ? saved.alerts.slice(0, MAX_ALERTS) : [],
      nextId: typeof saved.nextId === 'number' ? saved.nextId : 1,
    };
  } catch {
    return emptyWatchState();
  }
}

export function saveWatchState(state: WatchState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage blocked: watches last until the page is reloaded.
  }
}

const watchSlice = createSlice({
  name: 'watch',
  initialState: emptyWatchState,
  reducers: {
    watchAdded(state, action: PayloadAction<WatchedSpace>) {
      if (state.watches.some((w) => w.spaceId === action.payload.spaceId)) return;
      state.watches = [action.payload, ...state.watches].slice(0, MAX_WATCHES);
    },
    watchRemoved(state, action: PayloadAction<number>) {
      state.watches = state.watches.filter((w) => w.spaceId !== action.payload);
    },
    /** A watched space is free: the watch has done its job, and leaves an alert behind. */
    spaceFreed(state, action: PayloadAction<{ spaceId: number; at: string }>) {
      const watch = state.watches.find((w) => w.spaceId === action.payload.spaceId);
      if (!watch) return;
      state.watches = state.watches.filter((w) => w !== watch);
      state.alerts = [freedAlert(watch, action.payload.at, -state.nextId), ...state.alerts].slice(
        0,
        MAX_ALERTS,
      );
      state.nextId += 1;
    },
    localAlertsRead(state) {
      state.alerts.forEach((a) => (a.read = true));
    },
  },
});

export function freedAlert(watch: WatchedSpace, at: string, id = 0): AppNotification {
  return {
    id,
    kind: 'FREE',
    title: `${watch.code} is free`,
    body: 'Reserve it from the live map before someone else takes it.',
    reservationId: null,
    createdAt: at,
    read: false,
  };
}

export const { watchAdded, watchRemoved, spaceFreed, localAlertsRead } = watchSlice.actions;
export const watchReducer = watchSlice.reducer;
