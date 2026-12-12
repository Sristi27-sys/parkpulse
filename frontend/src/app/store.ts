import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { parkpulseApi } from '../api/parkpulseApi';
import { authReducer, loadSession, saveSession, type AuthState } from '../auth/authSlice';
import { connectionReducer, type ConnectionState } from '../connection/connectionSlice';
import {
  garageReducer,
  loadGarageState,
  saveGarageState,
  type GarageState,
} from '../garage/garageSlice';
import {
  loadWatchState,
  saveWatchState,
  watchReducer,
  type WatchState,
} from '../notifications/watchSlice';

const rootReducer = combineReducers({
  connection: connectionReducer,
  auth: authReducer,
  watch: watchReducer,
  garage: garageReducer,
  [parkpulseApi.reducerPath]: parkpulseApi.reducer,
});

export type RootState = ReturnType<typeof rootReducer>;

/**
 * The session, space watches and chosen garage are restored from localStorage unless the caller passes them
 * (tests), and every change is written back.
 */
export function makeStore(preloaded?: {
  connection?: ConnectionState;
  auth?: AuthState;
  watch?: WatchState;
  garage?: GarageState;
}) {
  const store = configureStore({
    reducer: rootReducer,
    preloadedState: {
      auth: { session: loadSession() },
      watch: loadWatchState(),
      garage: loadGarageState(),
      ...preloaded,
    },
    middleware: (getDefault) => getDefault().concat(parkpulseApi.middleware),
  });
  let saved = store.getState().auth.session;
  let savedWatch = store.getState().watch;
  let savedGarage = store.getState().garage;
  store.subscribe(() => {
    const { auth, watch, garage } = store.getState();
    if (garage !== savedGarage) {
      savedGarage = garage;
      saveGarageState(garage);
    }
    if (auth.session !== saved) {
      saved = auth.session;
      saveSession(auth.session);
    }
    if (watch !== savedWatch) {
      savedWatch = watch;
      saveWatchState(watch);
    }
  });
  return store;
}

export type AppStore = ReturnType<typeof makeStore>;
export type AppDispatch = AppStore['dispatch'];
