import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { parkpulseApi } from '../api/parkpulseApi';
import { authReducer, loadSession, saveSession, type AuthState } from '../auth/authSlice';
import { connectionReducer, type ConnectionState } from '../connection/connectionSlice';

const rootReducer = combineReducers({
  connection: connectionReducer,
  auth: authReducer,
  [parkpulseApi.reducerPath]: parkpulseApi.reducer,
});

export type RootState = ReturnType<typeof rootReducer>;

/**
 * The session is restored from localStorage unless the caller passes one (tests), and every
 * sign-in or sign-out is written back.
 */
export function makeStore(preloaded?: { connection?: ConnectionState; auth?: AuthState }) {
  const store = configureStore({
    reducer: rootReducer,
    preloadedState: { auth: { session: loadSession() }, ...preloaded },
    middleware: (getDefault) => getDefault().concat(parkpulseApi.middleware),
  });
  let saved = store.getState().auth.session;
  store.subscribe(() => {
    const session = store.getState().auth.session;
    if (session !== saved) {
      saved = session;
      saveSession(session);
    }
  });
  return store;
}

export type AppStore = ReturnType<typeof makeStore>;
export type AppDispatch = AppStore['dispatch'];
