import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import { selectSession, signedOut, type AuthState } from '../auth/authSlice';
import { API_URL } from '../config';
import type { ConnectionState } from '../connection/connectionSlice';
import { demoBackend } from '../demo/demoBackend';
import { demoBaseQuery } from '../demo/demoBaseQuery';
import type {
  AdminActivity,
  BuyPass,
  MonthlyPass,
  AppNotification,
  BusyHours,
  Forecast,
  AuthResponse,
  BookingSlot,
  CreateReservation,
  Garage,
  GarageStats,
  MonthTakings,
  GarageSummary,
  HourlyOccupancy,
  Level,
  LoginRequest,
  PaymentMethod,
  Quote,
  DemandPricing,
  DemandPricingStatus,
  Rate,
  Receipt,
  RegisterRequest,
  Reservation,
  SimulatorSettings,
  Space,
} from './types';

type State = { connection: ConnectionState; auth: AuthState };

const liveBaseQuery = fetchBaseQuery({
  baseUrl: API_URL,
  prepareHeaders: (headers, { getState }) => {
    const session = selectSession(getState() as State);
    if (session) headers.set('Authorization', `Bearer ${session.token}`);
    return headers;
  },
});

/**
 * Live API or in-browser demo backend, decided per request by the connection mode. A 401 on a
 * request that carried a token means the sign-in expired or the key changed: drop the session so
 * the next requests go out as a guest.
 */
const baseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (
  args,
  api,
  extra,
) => {
  const state = api.getState() as State;
  const session = selectSession(state);
  const result =
    state.connection.mode === 'demo'
      ? (demoBaseQuery(demoBackend, args, session?.token) as
          { data: unknown } | { error: FetchBaseQueryError })
      : await liveBaseQuery(args, api, extra);
  if ('error' in result && result.error?.status === 401 && session) {
    api.dispatch(signedOut());
  }
  return result;
};

export const parkpulseApi = createApi({
  reducerPath: 'api',
  baseQuery,
  tagTypes: [
    'Activity',
    'Notifications',
    'Passes',
    'Rates',
    'Reservations',
    'Simulator',
    'Spaces',
    'Summary',
  ],
  endpoints: (build) => ({
    register: build.mutation<AuthResponse, RegisterRequest>({
      query: (body) => ({ url: '/api/auth/register', method: 'POST', body }),
    }),
    login: build.mutation<AuthResponse, LoginRequest>({
      query: (body) => ({ url: '/api/auth/login', method: 'POST', body }),
    }),
    /** The signed-in user's reservations; only requested while signed in. */
    getMyReservations: build.query<Reservation[], void>({
      query: () => '/api/reservations/mine',
      providesTags: ['Reservations'],
    }),
    /** The signed-in user's latest alerts; NotificationCenter adds live ones to this cache entry. */
    getNotifications: build.query<AppNotification[], void>({
      query: () => '/api/notifications',
      providesTags: ['Notifications'],
    }),
    markNotificationsRead: build.mutation<null, void>({
      query: () => ({ url: '/api/notifications/read', method: 'POST' }),
      invalidatesTags: ['Notifications'],
    }),
    /** The API's VAPID key for Web Push (live API only). */
    getPushKey: build.query<{ publicKey: string }, void>({ query: () => '/api/push/public-key' }),
    savePushSubscription: build.mutation<null, PushSubscriptionJSON>({
      query: (body) => ({ url: '/api/push/subscriptions', method: 'POST', body }),
    }),
    deletePushSubscription: build.mutation<null, string>({
      query: (endpoint) => ({
        url: '/api/push/subscriptions',
        method: 'DELETE',
        params: { endpoint },
      }),
    }),
    getGarages: build.query<Garage[], void>({ query: () => '/api/garages' }),
    getRates: build.query<Rate[], number>({
      query: (garageId) => `/api/garages/${garageId}/rates`,
      providesTags: ['Rates'],
    }),
    /** Admin only. Refreshed by polling and whenever a booking changes. */
    getAdminStats: build.query<GarageStats, number>({
      query: (garageId) => `/api/admin/garages/${garageId}/stats`,
      providesTags: ['Reservations'],
    }),
    /** Admin only. Payments are kept for good, so any past month can be read. */
    getAdminTakings: build.query<MonthTakings, { garageId: number; month: string }>({
      query: ({ garageId, month }) => ({
        url: `/api/admin/garages/${garageId}/takings`,
        params: { month },
      }),
      providesTags: ['Reservations'],
    }),
    /** Admin only: the month's paid bookings as CSV text. */
    getTakingsCsv: build.query<string, { garageId: number; month: string }>({
      query: ({ garageId, month }) => ({
        url: `/api/admin/garages/${garageId}/takings.csv`,
        params: { month },
        // CSV on success; a ProblemDetail (JSON) on error.
        responseHandler: (response: Response) => (response.ok ? response.text() : response.json()),
      }),
      keepUnusedDataFor: 0,
    }),
    /** Admin only. */
    getBusyHours: build.query<BusyHours, { garageId: number; weeks: number }>({
      query: ({ garageId, weeks }) => ({
        url: `/api/admin/garages/${garageId}/busy-hours`,
        params: { weeks },
      }),
    }),
    /** Admin only: what admins changed, newest first. */
    getAdminActivity: build.query<AdminActivity[], void>({
      query: () => ({ url: '/api/admin/activity', params: { limit: 50 } }),
      providesTags: ['Activity'],
    }),
    updateRates: build.mutation<Rate[], { garageId: number; rates: Rate[] }>({
      query: ({ garageId, rates }) => ({
        url: `/api/admin/garages/${garageId}/rates`,
        method: 'PUT',
        body: rates,
      }),
      invalidatesTags: ['Rates', 'Activity'],
    }),
    /** Admin only. */
    getDemandPricing: build.query<DemandPricingStatus, number>({
      query: (garageId) => `/api/admin/garages/${garageId}/demand-pricing`,
      providesTags: ['Rates'],
    }),
    updateDemandPricing: build.mutation<
      DemandPricingStatus,
      { garageId: number; rule: DemandPricing }
    >({
      query: ({ garageId, rule }) => ({
        url: `/api/admin/garages/${garageId}/demand-pricing`,
        method: 'PUT',
        body: rule,
      }),
      invalidatesTags: ['Rates', 'Activity'],
    }),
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
    getForecast: build.query<Forecast, { garageId: number; hours: number }>({
      query: ({ garageId, hours }) => ({
        url: `/api/garages/${garageId}/analytics/forecast`,
        params: { hours },
      }),
      // Refetched by the pages every few minutes; the pattern changes slowly.
      keepUnusedDataFor: 300,
    }),
    getReservations: build.query<Reservation[], string>({
      query: (plate) => ({ url: '/api/reservations', params: { plate } }),
      providesTags: ['Reservations'],
    }),
    /** A space's booked slots from now on, so the reserve dialog can show what is taken. */
    getSpaceSlots: build.query<BookingSlot[], number>({
      query: (spaceId) => `/api/reservations/space/${spaceId}/slots`,
      providesTags: ['Reservations'],
    }),
    reserve: build.mutation<Reservation, CreateReservation>({
      query: (body) => ({ url: '/api/reservations', method: 'POST', body }),
      invalidatesTags: ['Reservations'],
    }),
    getByCheckInCode: build.query<Reservation, string>({
      query: (code) => `/api/reservations/check-in/${encodeURIComponent(code)}`,
      providesTags: ['Reservations'],
    }),
    /** The driver scanned their pass at the garage: the car has arrived. */
    checkIn: build.mutation<Reservation, string>({
      query: (code) => ({ url: '/api/reservations/check-in', method: 'POST', body: { code } }),
      invalidatesTags: ['Reservations'],
    }),
    /** startsAt (ISO) prices a later slot at the occupancy forecast for that hour. */
    getQuote: build.query<
      Quote,
      { spaceId: number; minutes: number; startsAt?: string; plate?: string }
    >({
      query: (params) => ({ url: '/api/reservations/quote', params }),
      providesTags: ['Rates', 'Passes'],
    }),
    getPassPrice: build.query<{ garageId: number; pricePaise: number }, number>({
      query: (garageId) => `/api/garages/${garageId}/pass-price`,
      providesTags: ['Rates'],
    }),
    getMyPasses: build.query<MonthlyPass[], void>({
      query: () => '/api/passes/mine',
      providesTags: ['Passes'],
    }),
    /** Simulated checkout, as for bookings. */
    buyPass: build.mutation<MonthlyPass, BuyPass>({
      query: (body) => ({ url: '/api/passes', method: 'POST', body }),
      invalidatesTags: ['Passes'],
    }),
    /** Admin only. */
    updatePassPrice: build.mutation<
      { garageId: number; pricePaise: number },
      { garageId: number; pricePaise: number }
    >({
      query: ({ garageId, pricePaise }) => ({
        url: `/api/admin/garages/${garageId}/pass-price`,
        method: 'PUT',
        body: { pricePaise },
      }),
      invalidatesTags: ['Rates', 'Activity'],
    }),
    /** Simulated checkout: always succeeds, no payment details are sent. */
    pay: build.mutation<Reservation, { id: number; method: PaymentMethod }>({
      query: ({ id, method }) => ({
        url: `/api/reservations/${id}/pay`,
        method: 'POST',
        body: { method },
      }),
      invalidatesTags: ['Reservations'],
    }),
    getReceipt: build.query<Receipt, number>({
      query: (id) => `/api/reservations/${id}/receipt`,
      providesTags: ['Reservations'],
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
      invalidatesTags: ['Simulator', 'Activity'],
    }),
  }),
});

export const {
  useRegisterMutation,
  useLoginMutation,
  useGetMyReservationsQuery,
  useGetNotificationsQuery,
  useMarkNotificationsReadMutation,
  useLazyGetPushKeyQuery,
  useSavePushSubscriptionMutation,
  useDeletePushSubscriptionMutation,
  useGetGaragesQuery,
  useGetRatesQuery,
  useGetAdminStatsQuery,
  useGetAdminTakingsQuery,
  useLazyGetTakingsCsvQuery,
  useGetBusyHoursQuery,
  useGetAdminActivityQuery,
  useGetDemandPricingQuery,
  useUpdateDemandPricingMutation,
  useUpdateRatesMutation,
  useGetLevelsQuery,
  useGetSpacesQuery,
  useGetSummaryQuery,
  useGetHourlyQuery,
  useGetForecastQuery,
  useGetReservationsQuery,
  useLazyGetReservationsQuery,
  useGetSpaceSlotsQuery,
  useReserveMutation,
  useCancelReservationMutation,
  useGetQuoteQuery,
  useGetPassPriceQuery,
  useGetMyPassesQuery,
  useBuyPassMutation,
  useUpdatePassPriceMutation,
  useGetByCheckInCodeQuery,
  useCheckInMutation,
  usePayMutation,
  useGetReceiptQuery,
  useGetSimulatorQuery,
  useUpdateSimulatorMutation,
} = parkpulseApi;
