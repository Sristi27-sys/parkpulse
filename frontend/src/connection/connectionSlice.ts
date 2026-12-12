import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

/**
 * checking: probing /api/actuator/health (at most 3 s on first load)
 * live:     data comes from the API, updates over STOMP
 * demo:     the API did not answer; seed data and an in-browser simulator stand in
 */
export type DataMode = 'checking' | 'live' | 'demo';

/** State of the STOMP WebSocket while in live mode. */
export type SocketStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting';

export interface ConnectionState {
  mode: DataMode;
  socket: SocketStatus;
  /** When the next live-API retry is due (epoch ms), while in demo mode. */
  nextRetryAt: number | null;
}

const initialState: ConnectionState = { mode: 'checking', socket: 'idle', nextRetryAt: null };

const connectionSlice = createSlice({
  name: 'connection',
  initialState,
  reducers: {
    wentLive(state) {
      state.mode = 'live';
      state.nextRetryAt = null;
    },
    wentDemo(state, action: PayloadAction<{ nextRetryAt: number | null }>) {
      state.mode = 'demo';
      state.socket = 'idle';
      state.nextRetryAt = action.payload.nextRetryAt;
    },
    socketChanged(state, action: PayloadAction<SocketStatus>) {
      state.socket = action.payload;
    },
  },
});

export const { wentLive, wentDemo, socketChanged } = connectionSlice.actions;
export const connectionReducer = connectionSlice.reducer;

/** What the header indicator shows. */
export type IndicatorState = 'connecting' | 'live' | 'reconnecting' | 'demo';

export function indicatorState({ mode, socket }: ConnectionState): IndicatorState {
  if (mode === 'demo') return 'demo';
  if (mode === 'checking') return 'connecting';
  if (socket === 'connected') return 'live';
  return socket === 'reconnecting' ? 'reconnecting' : 'connecting';
}
