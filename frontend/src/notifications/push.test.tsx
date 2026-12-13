import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import type { Mock } from 'vitest';
import { makeStore } from '../app/store';
import { signedIn } from '../auth/authSlice';
import { wentDemo, wentLive } from '../connection/connectionSlice';
import { base64UrlToBytes, subscribeToPush, unsubscribeFromPush } from './pushAlerts';
import { PushAlertsSwitch } from './PushAlertsSwitch';

// The API's key from PushIT's world: any 65-byte uncompressed point will do here.
const KEY =
  'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
const SUBSCRIPTION = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
  keys: { p256dh: 'BCVx', auth: 'BTBZ' },
};

interface FakePush {
  existing: { key: Uint8Array; unsubscribe: Mock<() => boolean> } | null;
  subscribe: Mock<(options: { applicationServerKey: Uint8Array }) => Promise<unknown>>;
}

/** A browser with a service worker, the Push API and notification permission `permission`. */
function fakeBrowser(permission: NotificationPermission = 'granted'): FakePush {
  const push: FakePush = {
    existing: null,
    subscribe: vi.fn((options: { applicationServerKey: Uint8Array }) => {
      push.existing = { key: options.applicationServerKey, unsubscribe: vi.fn(() => true) };
      return Promise.resolve(asSubscription(push));
    }),
  };
  const asSubscription = (p: FakePush) =>
    p.existing && {
      endpoint: SUBSCRIPTION.endpoint,
      options: { applicationServerKey: p.existing.key.buffer },
      toJSON: () => SUBSCRIPTION,
      unsubscribe: () => {
        p.existing?.unsubscribe();
        p.existing = null;
        return Promise.resolve(true);
      },
    };
  const registration = {
    pushManager: {
      getSubscription: () => Promise.resolve(asSubscription(push)),
      subscribe: push.subscribe,
    },
  };
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal(
    'Notification',
    Object.assign(class {}, {
      permission,
      requestPermission: vi.fn(() => Promise.resolve(permission)),
    }),
  );
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistration: () => Promise.resolve(registration) },
  });
  return push;
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('push subscriptions in the browser', () => {
  it('decodes the base64url server key', () => {
    expect(Array.from(base64UrlToBytes('BTBZMqHH6r4Tts7J_aSIgg'))).toHaveLength(16);
    expect(base64UrlToBytes(KEY)[0]).toBe(4);
  });

  it('subscribes with the server key, and reuses a subscription made with it', async () => {
    const push = fakeBrowser();

    expect(await subscribeToPush(KEY)).toEqual(SUBSCRIPTION);
    expect(push.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: base64UrlToBytes(KEY),
    });

    await subscribeToPush(KEY);
    expect(push.subscribe).toHaveBeenCalledTimes(1);
  });

  it('replaces a subscription made with another key', async () => {
    const push = fakeBrowser();
    await subscribeToPush(KEY);
    const old = push.existing!;

    await subscribeToPush('BTBZMqHH6r4Tts7J_aSIgg');

    expect(old.unsubscribe).toHaveBeenCalled();
    expect(push.subscribe).toHaveBeenCalledTimes(2);
  });

  it('refuses when notifications are blocked', async () => {
    fakeBrowser('denied');
    await expect(subscribeToPush(KEY)).rejects.toThrow('blocked');
  });

  it('unsubscribes and hands back the endpoint for the API', async () => {
    fakeBrowser();
    await subscribeToPush(KEY);

    expect(await unsubscribeFromPush()).toBe(SUBSCRIPTION.endpoint);
    expect(await unsubscribeFromPush()).toBeNull();
  });
});

describe('the push alerts switch', () => {
  const auth = {
    token: 'token-1',
    expiresAt: '2099-01-01T00:00:00Z',
    user: { id: 7, email: 'asha@example.com', displayName: 'Asha', role: 'USER' as const },
  };

  function renderSwitch(mode: 'live' | 'demo', withSession = true) {
    const store = makeStore();
    store.dispatch(mode === 'live' ? wentLive() : wentDemo({ nextRetryAt: null }));
    if (withSession) store.dispatch(signedIn({ response: auth, origin: mode }));
    render(
      <Provider store={store}>
        <PushAlertsSwitch />
      </Provider>,
    );
    return screen.getByRole('switch', { name: /Push alerts on this device/ });
  }

  it('needs the live API and a sign-in', () => {
    fakeBrowser();
    expect(renderSwitch('demo')).toBeDisabled();
    expect(screen.getByText(/Needs the live API/)).toBeInTheDocument();
  });

  it('asks a guest to sign in', () => {
    fakeBrowser();
    expect(renderSwitch('live', false)).toBeDisabled();
    expect(screen.getByText(/Sign in to get push alerts/)).toBeInTheDocument();
  });

  it('explains when the browser has no push', () => {
    expect(renderSwitch('live')).toBeDisabled();
    expect(screen.getByText(/can’t receive push alerts/)).toBeInTheDocument();
  });

  it('subscribes this device and registers it with the API', async () => {
    fakeBrowser();
    const calls: { method: string; url: string; body: string; auth: string | null }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: Request) => {
        calls.push({
          method: input.method,
          url: input.url,
          body: await input.text(),
          auth: input.headers.get('Authorization'),
        });
        return input.url.endsWith('/api/push/public-key')
          ? Response.json({ publicKey: KEY })
          : new Response(null, { status: 204 });
      }),
    );
    const toggle = renderSwitch('live');

    await userEvent.click(toggle);

    await waitFor(() => expect(toggle).toBeChecked());
    expect(calls.map((c) => `${c.method} ${new URL(c.url).pathname}`)).toEqual([
      'GET /api/push/public-key',
      'POST /api/push/subscriptions',
    ]);
    expect(JSON.parse(calls[1]!.body)).toEqual(SUBSCRIPTION);
    expect(calls[1]!.auth).toBe('Bearer token-1');

    await userEvent.click(toggle);

    await waitFor(() => expect(toggle).not.toBeChecked());
    const last = calls.at(-1)!;
    expect(last.method).toBe('DELETE');
    expect(new URL(last.url).searchParams.get('endpoint')).toBe(SUBSCRIPTION.endpoint);
  });
});
