import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AuthResponse, User } from '../api/types';
import type { DataMode } from '../connection/connectionSlice';

/**
 * A signed-in session. `origin` records which backend issued the token: a live API token means
 * nothing to the in-browser demo backend and vice versa, so a session only counts while the app
 * is in the mode it came from (see selectSession).
 */
export interface Session {
  token: string;
  expiresAt: string;
  user: User;
  origin: 'live' | 'demo';
}

export interface AuthState {
  session: Session | null;
}

const STORAGE_KEY = 'parkpulse.session';

export function loadSession(now: number = Date.now()): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as Session;
    if (!session.token || !session.user || Date.parse(session.expiresAt) <= now) return null;
    return session;
  } catch {
    return null;
  }
}

export function saveSession(session: Session | null) {
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked: the session lasts until the page is reloaded.
  }
}

const authSlice = createSlice({
  name: 'auth',
  initialState: (): AuthState => ({ session: null }),
  reducers: {
    signedIn(state, action: PayloadAction<{ response: AuthResponse; origin: Session['origin'] }>) {
      const { response, origin } = action.payload;
      state.session = { ...response, origin };
    },
    signedOut(state) {
      state.session = null;
    },
  },
});

export const { signedIn, signedOut } = authSlice.actions;
export const authReducer = authSlice.reducer;

/** The session usable right now: issued by the backend currently in use, and not expired. */
export function selectSession(
  state: { auth: AuthState; connection: { mode: DataMode } },
  now: number = Date.now(),
): Session | null {
  const session = state.auth.session;
  if (!session || session.origin !== state.connection.mode) return null;
  return Date.parse(session.expiresAt) > now ? session : null;
}
