import type { FetchArgs } from '@reduxjs/toolkit/query';
import type { CreateReservation, SimulatorSettings } from '../api/types';
import type { DemoBackend, DemoResult } from './demoBackend';

/** Routes the same requests RTK Query would send to the API onto the in-memory demo backend. */
export function demoBaseQuery(backend: DemoBackend, args: string | FetchArgs): DemoResult<unknown> {
  const request = typeof args === 'string' ? { url: args } : args;
  const method = (request.method ?? 'GET').toUpperCase();
  const params = (request.params ?? {}) as Record<string, string | undefined>;
  const url = request.url;
  let m: RegExpMatchArray | null;

  if (method === 'GET' && url === '/api/garages') return backend.garages();
  if (method === 'GET' && (m = url.match(/^\/api\/garages\/(\d+)\/levels$/)))
    return backend.levels(Number(m[1]));
  if (method === 'GET' && (m = url.match(/^\/api\/levels\/(\d+)\/spaces$/)))
    return backend.spacesOn(Number(m[1]));
  if (method === 'GET' && (m = url.match(/^\/api\/garages\/(\d+)\/summary$/)))
    return backend.summary(Number(m[1]));
  if (method === 'GET' && (m = url.match(/^\/api\/garages\/(\d+)\/analytics\/hourly$/))) {
    return backend.hourly(Number(m[1]), params.date ?? '');
  }
  if (method === 'POST' && url === '/api/reservations')
    return backend.reserve(request.body as CreateReservation);
  if (method === 'GET' && url === '/api/reservations')
    return backend.reservationsFor(params.plate ?? '');
  if (method === 'DELETE' && (m = url.match(/^\/api\/reservations\/(\d+)$/)))
    return backend.cancel(Number(m[1]));
  if (method === 'GET' && url === '/api/simulator') return backend.simulator();
  if (method === 'PUT' && url === '/api/simulator')
    return backend.updateSimulator(request.body as SimulatorSettings);

  return {
    error: { status: 404, data: { status: 404, title: 'Not found', detail: `${method} ${url}` } },
  };
}
