import { useEffect } from 'react';
import { useStore } from 'react-redux';
import { parkpulseApi } from '../api/parkpulseApi';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import type { RootState } from '../app/store';
import { selectSession } from '../auth/authSlice';
import { API_URL, DEMO_RETRY_MS, HEALTH_TIMEOUT_MS, WS_URL } from '../config';
import { demoBackend } from '../demo/demoBackend';
import { connectLive, disconnectLive, refreshLiveAuth } from '../live/stompClient';
import { socketChanged, wentDemo, wentLive } from './connectionSlice';
import { isApiUp } from './health';

/**
 * Demo mode, as the spec requires: on load, probe the API for up to 3 s. If it does not answer
 * (the free Render service is asleep), show seed data with an in-browser simulator and keep
 * retrying every 20 s. When the API answers, switch to live data without reloading the page.
 */
export function useConnectionManager(): void {
  const dispatch = useAppDispatch();
  const mode = useAppSelector((s) => s.connection.mode);
  const token = useAppSelector((s) => selectSession(s)?.token);
  const store = useStore<RootState>();

  // Probe, then retry while in demo mode. Once live, stop probing.
  useEffect(() => {
    if (!API_URL) {
      dispatch(wentDemo({ nextRetryAt: null }));
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const probe = async () => {
      const up = await isApiUp(API_URL, HEALTH_TIMEOUT_MS);
      if (cancelled) return;
      if (up) {
        dispatch(wentLive());
      } else {
        dispatch(wentDemo({ nextRetryAt: Date.now() + DEMO_RETRY_MS }));
        timer = setTimeout(() => void probe(), DEMO_RETRY_MS);
      }
    };
    void probe();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [dispatch]);

  // Run whichever data source the mode needs, and drop cached data from the other one.
  useEffect(() => {
    if (mode === 'checking') return;
    dispatch(parkpulseApi.util.resetApiState());
    if (mode === 'demo') {
      demoBackend.start();
      return () => demoBackend.stop();
    }
    connectLive(
      WS_URL,
      (status) => {
        dispatch(socketChanged(status));
        // STOMP does not replay messages missed while (re)connecting: refetch what they update.
        if (status === 'connected') {
          dispatch(parkpulseApi.util.invalidateTags(['Spaces', 'Summary', 'Notifications']));
        }
      },
      () => selectSession(store.getState())?.token,
    );
    return () => disconnectLive();
  }, [mode, dispatch, store]);

  // Signing in or out changes who the socket belongs to.
  useEffect(() => {
    if (mode === 'live') refreshLiveAuth();
  }, [mode, token]);
}
