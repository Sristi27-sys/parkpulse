import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { parkpulseApi } from '../api/parkpulseApi';
import { connectionReducer, type ConnectionState } from '../connection/connectionSlice';

const rootReducer = combineReducers({
  connection: connectionReducer,
  [parkpulseApi.reducerPath]: parkpulseApi.reducer,
});

export type RootState = ReturnType<typeof rootReducer>;

export function makeStore(preloaded?: { connection?: ConnectionState }) {
  return configureStore({
    reducer: rootReducer,
    preloadedState: preloaded,
    middleware: (getDefault) => getDefault().concat(parkpulseApi.middleware),
  });
}

export type AppStore = ReturnType<typeof makeStore>;
export type AppDispatch = AppStore['dispatch'];
