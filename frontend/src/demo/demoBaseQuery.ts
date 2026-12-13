import type { FetchArgs } from '@reduxjs/toolkit/query';
import type {
  CreateReservation,
  BuyPass,
  DemandPricing,
  Rate,
  LoginRequest,
  PaymentMethod,
  RegisterRequest,
  SimulatorSettings,
} from '../api/types';
import type { DemoBackend, DemoResult } from './demoBackend';

/**
 * Routes the same requests RTK Query would send to the API onto the in-memory demo backend.
 * `token` stands in for the Authorization header.
 */
export function demoBaseQuery(
  backend: DemoBackend,
  args: string | FetchArgs,
  token?: string,
): DemoResult<unknown> {
  const request = typeof args === 'string' ? { url: args } : args;
  const method = (request.method ?? 'GET').toUpperCase();
  const params = (request.params ?? {}) as Record<string, string | undefined>;
  const url = request.url;
  let m: RegExpMatchArray | null;

  if (method === 'POST' && url === '/api/auth/register')
    return backend.register(request.body as RegisterRequest);
  if (method === 'POST' && url === '/api/auth/login')
    return backend.login(request.body as LoginRequest);
  if (method === 'GET' && url === '/api/reservations/mine') return backend.myReservations(token);
  if (method === 'GET' && url === '/api/passes/mine') return backend.myPasses(token);
  if (method === 'POST' && url === '/api/passes')
    return backend.buyPass(request.body as BuyPass, token);
  if (method === 'GET' && (m = url.match(/^\/api\/garages\/(\d+)\/pass-price$/)))
    return backend.passPrice(Number(m[1]));
  if (method === 'PUT' && (m = url.match(/^\/api\/admin\/garages\/(\d+)\/pass-price$/)))
    return backend.updatePassPrice(
      Number(m[1]),
      (request.body as { pricePaise: number }).pricePaise,
    );
  if (method === 'GET' && url === '/api/notifications') return backend.notificationsFor(token);
  if (method === 'POST' && url === '/api/notifications/read')
    return backend.markNotificationsRead(token);
  if (method === 'GET' && (m = url.match(/^\/api\/reservations\/space\/(\d+)\/slots$/)))
    return backend.slots(Number(m[1]));
  if (method === 'GET' && url === '/api/garages') return backend.garages();
  if (method === 'GET' && (m = url.match(/^\/api\/admin\/garages\/(\d+)\/stats$/)))
    return backend.adminStats(Number(m[1]));
  if (method === 'GET' && (m = url.match(/^\/api\/admin\/garages\/(\d+)\/takings$/)))
    return backend.adminTakings(Number(m[1]), params.month);
  if (method === 'GET' && (m = url.match(/^\/api\/admin\/garages\/(\d+)\/takings\.csv$/)))
    return backend.adminTakingsCsv(Number(m[1]), params.month);
  if (method === 'GET' && (m = url.match(/^\/api\/admin\/garages\/(\d+)\/busy-hours$/)))
    return backend.adminBusyHours(Number(m[1]), Number(params.weeks ?? 4));
  if (method === 'GET' && url === '/api/admin/activity')
    return backend.adminActivity(Number(params.limit ?? 50));
  if (method === 'GET' && (m = url.match(/^\/api\/admin\/garages\/(\d+)\/demand-pricing$/)))
    return backend.adminDemandPricing(Number(m[1]));
  if (method === 'PUT' && (m = url.match(/^\/api\/admin\/garages\/(\d+)\/demand-pricing$/)))
    return backend.updateDemandPricing(Number(m[1]), request.body as DemandPricing);
  if (method === 'PUT' && (m = url.match(/^\/api\/admin\/garages\/(\d+)\/rates$/)))
    return backend.updateRates(Number(m[1]), request.body as Rate[]);
  if (method === 'GET' && (m = url.match(/^\/api\/garages\/(\d+)\/rates$/)))
    return backend.rates(Number(m[1]));
  if (method === 'GET' && (m = url.match(/^\/api\/reservations\/check-in\/([^/]+)$/)))
    return backend.byCheckInCode(decodeURIComponent(m[1]!));
  if (method === 'POST' && url === '/api/reservations/check-in')
    return backend.checkIn((request.body as { code: string }).code);
  if (method === 'GET' && url === '/api/reservations/quote')
    return backend.quote(
      Number(params.spaceId),
      Number(params.minutes),
      params.startsAt,
      params.plate,
    );
  if (method === 'POST' && (m = url.match(/^\/api\/reservations\/(\d+)\/pay$/)))
    return backend.pay(Number(m[1]), (request.body as { method: PaymentMethod }).method, token);
  if (method === 'GET' && (m = url.match(/^\/api\/reservations\/(\d+)\/receipt$/)))
    return backend.receipt(Number(m[1]), token);
  if (method === 'GET' && (m = url.match(/^\/api\/garages\/(\d+)\/levels$/)))
    return backend.levels(Number(m[1]));
  if (method === 'GET' && (m = url.match(/^\/api\/levels\/(\d+)\/spaces$/)))
    return backend.spacesOn(Number(m[1]));
  if (method === 'GET' && (m = url.match(/^\/api\/garages\/(\d+)\/summary$/)))
    return backend.summary(Number(m[1]));
  if (method === 'GET' && (m = url.match(/^\/api\/garages\/(\d+)\/analytics\/forecast$/)))
    return backend.forecast(Number(m[1]), Number(params.hours ?? 12));
  if (method === 'GET' && (m = url.match(/^\/api\/garages\/(\d+)\/analytics\/hourly$/))) {
    return backend.hourly(Number(m[1]), params.date ?? '');
  }
  if (method === 'POST' && url === '/api/reservations')
    return backend.reserve(request.body as CreateReservation, token);
  if (method === 'GET' && url === '/api/reservations')
    return backend.reservationsFor(params.plate ?? '');
  if (method === 'DELETE' && (m = url.match(/^\/api\/reservations\/(\d+)$/)))
    return backend.cancel(Number(m[1]), token);
  if (method === 'GET' && url === '/api/simulator') return backend.simulator();
  if (method === 'PUT' && url === '/api/simulator')
    return backend.updateSimulator(request.body as SimulatorSettings);

  return {
    error: { status: 404, data: { status: 404, title: 'Not found', detail: `${method} ${url}` } },
  };
}
