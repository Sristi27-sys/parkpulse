import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { makeStore } from '../app/store';
import { signedIn } from '../auth/authSlice';
import {
  demoBackend,
  DemoBackend,
  WARN_BEFORE_MS,
  type DemoResult,
  type DemoSeed,
} from '../demo/demoBackend';
import seed from '../demo/seed.json';
import { NotificationCenter } from './NotificationCenter';
import {
  emptyWatchState,
  localAlertsRead,
  spaceFreed,
  watchAdded,
  watchReducer,
} from './watchSlice';

function data<T>(result: DemoResult<T>): T {
  if ('error' in result) throw new Error(`expected data, got ${JSON.stringify(result.error)}`);
  return result.data;
}

const HOUR = 3_600_000;

describe('space watches', () => {
  const watch = { spaceId: 7, levelId: 1, code: 'L1-A07' };

  it('adds a watch once, and turns it into an alert when the space frees up', () => {
    let state = watchReducer(emptyWatchState(), watchAdded(watch));
    state = watchReducer(state, watchAdded(watch));
    expect(state.watches).toEqual([watch]);

    state = watchReducer(state, spaceFreed({ spaceId: 99, at: '2026-12-12T10:00:00Z' }));
    expect(state.alerts).toEqual([]);

    state = watchReducer(state, spaceFreed({ spaceId: 7, at: '2026-12-12T10:00:00Z' }));
    expect(state.watches).toEqual([]);
    expect(state.alerts).toEqual([
      expect.objectContaining({ id: -1, kind: 'FREE', title: 'L1-A07 is free', read: false }),
    ]);

    state = watchReducer(state, localAlertsRead());
    expect(state.alerts[0]?.read).toBe(true);
  });
});

describe('demo booking alerts', () => {
  function setUp() {
    let now = new Date('2026-12-12T09:00:00Z');
    const b = new DemoBackend(seed as DemoSeed, () => now);
    // No random cars: the reserved car must not arrive and fulfil the booking mid-test.
    data(b.updateSimulator({ enabled: false, eventsPerSecond: 1 }));
    const token = data(
      b.register({ email: 'asha@example.com', password: 'correct horse', displayName: 'Asha' }),
    ).token;
    const heard: string[] = [];
    b.onNotification((_, n) => heard.push(n.kind));
    const free = data(b.spacesOn(1)).filter((s) => s.status === 'FREE');
    const book = (spaceId: number, withToken?: string) =>
      data(
        b.reserve(
          {
            spaceId,
            driverName: 'Asha',
            plate: 'UP16AB1234',
            minutes: 30,
            startsAt: new Date(now.getTime() + 2 * HOUR).toISOString(),
          },
          withToken,
        ),
      );
    return { b, token, heard, free, book, setNow: (ms: number) => (now = new Date(ms)) };
  }

  it('tells a signed-in driver when the hold starts, ends soon and expires', () => {
    const { b, token, heard, free, book, setNow } = setUp();
    const r = book(free[0]!.id, token);
    book(free[1]!.id); // a guest's booking: no account to notify

    setNow(Date.parse(r.startsAt) - 5 * 60_000);
    b.tick();
    expect(heard).toEqual(['HELD']);

    setNow(Date.parse(r.expiresAt) - WARN_BEFORE_MS + 1_000);
    b.tick();
    b.tick();
    expect(heard).toEqual(['HELD', 'EXPIRING']);

    setNow(Date.parse(r.expiresAt) + 1_000);
    b.tick();
    expect(heard).toEqual(['HELD', 'EXPIRING', 'EXPIRED']);

    const inbox = data(b.notificationsFor(token));
    expect(inbox.map((n) => n.kind)).toEqual(['EXPIRED', 'EXPIRING', 'HELD']);
    expect(inbox[1]?.title).toBe(`Hold on ${r.spaceCode} ends in 2 minutes`);
    data(b.markNotificationsRead(token));
    expect(data(b.notificationsFor(token)).every((n) => n.read)).toBe(true);
    expect('error' in b.notificationsFor(undefined)).toBe(true);
  });
});

describe('alerts menu', () => {
  const demoStore = () =>
    makeStore({
      connection: { mode: 'demo', socket: 'idle', nextRetryAt: null },
      auth: { session: null },
      watch: emptyWatchState(),
    });

  it('alerts a guest when a watched space frees up', async () => {
    const store = demoStore();
    render(
      <Provider store={store}>
        <NotificationCenter />
      </Provider>,
    );
    const space = data(demoBackend.spacesOn(1)).find((s) => s.status === 'FREE')!;
    const r = data(
      demoBackend.reserve({
        spaceId: space.id,
        driverName: 'Ravi',
        plate: 'DL3CAB1234',
        minutes: 30,
      }),
    );
    act(() => {
      store.dispatch(watchAdded({ spaceId: space.id, levelId: space.levelId, code: space.code }));
    });

    act(() => void demoBackend.cancel(r.id));

    expect(await screen.findByText(`${space.code} is free`)).toBeInTheDocument();
    expect(store.getState().watch.watches).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Alerts, 1 unread' }));
    expect(screen.getByText(/Sign in to get alerts about your bookings/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mark all read' }));
    // The open menu hides the rest of the page from assistive tech, hence hidden: true.
    expect(screen.getByRole('button', { name: 'Alerts', hidden: true })).toBeInTheDocument();
  });

  it('shows a signed-in user their booking alerts as they happen', async () => {
    const store = demoStore();
    const auth = data(
      demoBackend.register({
        email: `bell-${Date.now()}@example.com`,
        password: 'correct horse',
        displayName: 'Bell',
      }),
    );
    store.dispatch(signedIn({ response: auth, origin: 'demo' }));
    render(
      <Provider store={store}>
        <NotificationCenter />
      </Provider>,
    );
    const space = data(demoBackend.spacesOn(2)).find((s) => s.status === 'FREE')!;
    const r = data(
      demoBackend.reserve(
        {
          spaceId: space.id,
          driverName: 'Bell',
          plate: 'UP16AB1234',
          minutes: 30,
          startsAt: new Date(Date.now() + 2 * HOUR).toISOString(),
        },
        auth.token,
      ),
    );
    await screen.findByRole('button', { name: 'Alerts' });

    act(() => demoBackend.holdDue(new Date(Date.parse(r.startsAt) - 60_000)));

    expect(await screen.findByText(`Space ${r.spaceCode} is held for you`)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Alerts, 1 unread' })).toBeInTheDocument();
  });
});
