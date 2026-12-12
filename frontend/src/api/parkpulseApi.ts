import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import { API_URL } from '../config';
import type { ConnectionState } from '../connection/connectionSlice';
import { demoBackend } from '../demo/demoBackend';
import { demoBaseQuery } from '../demo/demoBaseQuery';
import type {
  CreateReservation,
  Garage,
  GarageSummary,
  HourlyOccupancy,
  Level,
  Reservation,
  SimulatorSettings,
  Space,
} from './types';

const liveBaseQuery = fetchBaseQuery({ baseUrl: API_URL });

/** Live API or in-browser demo backend, decided per request by the connection mode. */
const baseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = (
  args,
  api,
  extra,
) => {
  const { mode } = (api.getState() as { connection: ConnectionState }).connection;
  if (mode === 'demo') {
    return demoBaseQuery(demoBackend, args) as { data: unknown } | { error: FetchBaseQueryError };
  }
  return liveBaseQuery(args, api, extra);
};

export const parkpulseApi = createApi({
  reducerPath: 'api',
  baseQuery,
  tagTypes: ['Reservations', 'Simulator', 'Spaces', 'Summary'],
  endpoints: (build) => ({
    getGarages: build.query<Garage[], void>({ query: () => '/api/garages' }),
    getLevels: build.query<Level[], number>({
      query: (garageId) => `/api/garages/${garageId}/levels`,
    }),
    /**
     * Kept current by useLiveSpaces, which patches this cache entry from STOMP events while the
     * level is on screen. Tagged so a WebSocket (re)connect can refetch it: events sent while the
     * socket was down are not replayed.
     */
    getSpaces: build.query<Space[], number>({
      query: (levelId) => `/api/levels/${levelId}/spaces`,
      providesTags: ['Spaces'],
    }),
    /** Kept current by useLiveSummary. */
    getSummary: build.query<GarageSummary, number>({
      query: (garageId) => `/api/garages/${garageId}/summary`,
      providesTags: ['Summary'],
    }),
    getHourly: build.query<HourlyOccupancy, { garageId: number; date: string }>({
      query: ({ garageId, date }) => ({
        url: `/api/garages/${garageId}/analytics/hourly`,
        params: { date },
      }),
    }),
    getReservations: build.query<Reservation[], string>({
      query: (plate) => ({ url: '/api/reservations', params: { plate } }),
      providesTags: ['Reservations'],
    }),
    reserve: build.mutation<Reservation, CreateReservation>({
      query: (body) => ({ url: '/api/reservations', method: 'POST', body }),
      invalidatesTags: ['Reservations'],
    }),
    cancelReservation: build.mutation<null, number>({
      query: (id) => ({ url: `/api/reservations/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Reservations'],
    }),
    getSimulator: build.query<SimulatorSettings, void>({
      query: () => '/api/simulator',
      providesTags: ['Simulator'],
    }),
    updateSimulator: build.mutation<SimulatorSettings, SimulatorSettings>({
      query: (body) => ({ url: '/api/simulator', method: 'PUT', body }),
      invalidatesTags: ['Simulator'],
    }),
  }),
});

export const {
  useGetGaragesQuery,
  useGetLevelsQuery,
  useGetSpacesQuery,
  useGetSummaryQuery,
  useGetHourlyQuery,
  useGetReservationsQuery,
  useReserveMutation,
  useCancelReservationMutation,
  useGetSimulatorQuery,
  useUpdateSimulatorMutation,
} = parkpulseApi;
