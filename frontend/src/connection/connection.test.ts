import {
  connectionReducer,
  indicatorState,
  socketChanged,
  wentDemo,
  wentLive,
  type ConnectionState,
} from './connectionSlice';
import { isApiUp } from './health';

const initial = connectionReducer(undefined, { type: 'init' });

describe('connection reducer', () => {
  it('starts by checking the API', () => {
    expect(initial).toEqual({ mode: 'checking', socket: 'idle', nextRetryAt: null });
  });

  it('records demo mode with the next retry time, then going live clears it', () => {
    const demo = connectionReducer(initial, wentDemo({ nextRetryAt: 12345 }));
    expect(demo).toMatchObject({ mode: 'demo', nextRetryAt: 12345 });

    const live = connectionReducer(demo, wentLive());
    expect(live).toMatchObject({ mode: 'live', nextRetryAt: null });
  });

  it.each<[Partial<ConnectionState>, string]>([
    [{ mode: 'checking' }, 'connecting'],
    [{ mode: 'demo' }, 'demo'],
    [{ mode: 'live', socket: 'connecting' }, 'connecting'],
    [{ mode: 'live', socket: 'connected' }, 'live'],
    [{ mode: 'live', socket: 'reconnecting' }, 'reconnecting'],
  ])('shows %o as %s', (state, expected) => {
    expect(indicatorState({ ...initial, ...state })).toBe(expected);
  });

  it('tracks the socket', () => {
    expect(connectionReducer(initial, socketChanged('reconnecting')).socket).toBe('reconnecting');
  });
});

describe('isApiUp', () => {
  const respond = (status: number, body: unknown) =>
    vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(body), { status }));

  it('is true when health says UP', async () => {
    const fetchMock = respond(200, { status: 'UP' });
    await expect(isApiUp('https://api.test', 3000, fetchMock)).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.test/api/actuator/health',
      expect.anything(),
    );
  });

  it('is false for an error status, a DOWN body or a network failure', async () => {
    await expect(isApiUp('https://api.test', 3000, respond(503, { status: 'DOWN' }))).resolves.toBe(
      false,
    );
    await expect(isApiUp('https://api.test', 3000, respond(200, { status: 'DOWN' }))).resolves.toBe(
      false,
    );
    await expect(
      isApiUp(
        'https://api.test',
        3000,
        vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline')),
      ),
    ).resolves.toBe(false);
  });

  it('gives up after the timeout (a sleeping server can take a minute to answer)', async () => {
    vi.useFakeTimers();
    try {
      const hanging = vi.fn<typeof fetch>(
        (_url, init) =>
          new Promise((_resolve, reject) =>
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
          ),
      );
      const result = isApiUp('https://api.test', 3000, hanging);
      await vi.advanceTimersByTimeAsync(3000);
      await expect(result).resolves.toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
