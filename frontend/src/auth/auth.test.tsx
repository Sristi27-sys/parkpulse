import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import type { AuthResponse } from '../api/types';
import { makeStore } from '../app/store';
import { DemoBackend, type DemoResult, type DemoSeed } from '../demo/demoBackend';
import { demoBaseQuery } from '../demo/demoBaseQuery';
import seed from '../demo/seed.json';
import SimulatorPage from '../pages/SimulatorPage';
import { AccountButton } from './AccountButton';
import { loadSession, selectSession, signedIn, type Session } from './authSlice';
import { validateRegistration } from './validation';

const NOW = Date.parse('2026-12-12T10:00:00Z');

const response = (role: 'USER' | 'ADMIN' = 'USER'): AuthResponse => ({
  token: 'token-1',
  expiresAt: new Date(NOW + 3_600_000).toISOString(),
  user: { id: 1, email: 'asha@example.com', displayName: 'Asha', role },
});

function data<T>(result: DemoResult<T>): T {
  if ('error' in result) throw new Error(`expected data, got ${JSON.stringify(result.error)}`);
  return result.data;
}

function status(result: DemoResult<unknown>): number {
  return 'error' in result ? result.error.status : 200;
}

describe('session', () => {
  beforeEach(() => localStorage.clear());

  it('only counts in the mode that issued it, and not after it expires', () => {
    const session: Session = { ...response(), origin: 'live' };
    const state = (mode: 'live' | 'demo') => ({
      auth: { session },
      connection: { mode },
    });
    expect(selectSession(state('live'), NOW)).toBe(session);
    expect(selectSession(state('demo'), NOW)).toBeNull();
    expect(selectSession(state('live'), NOW + 3_600_000)).toBeNull();
  });

  it('is saved on sign-in and restored by the next store', () => {
    const store = makeStore({ connection: { mode: 'live', socket: 'idle', nextRetryAt: null } });
    // makeStore restores with the real clock, so this one must still be valid now.
    const expiresAt = new Date(Date.now() + 60_000).toISOString();
    store.dispatch(signedIn({ response: { ...response(), expiresAt }, origin: 'live' }));

    expect(loadSession()?.user.displayName).toBe('Asha');
    expect(makeStore().getState().auth.session?.token).toBe('token-1');
  });

  it('ignores an expired or corrupt saved session', () => {
    localStorage.setItem('parkpulse.session', '{not json');
    expect(loadSession(NOW)).toBeNull();
    localStorage.setItem(
      'parkpulse.session',
      JSON.stringify({ ...response(), expiresAt: '2026-12-12T09:00:00Z', origin: 'live' }),
    );
    expect(loadSession(NOW)).toBeNull();
  });
});

describe('validateRegistration', () => {
  it('needs an email, a password of 8-72 bytes and a name', () => {
    expect(
      validateRegistration({
        email: 'asha@example.com',
        password: 'correct horse',
        displayName: 'Asha',
      }),
    ).toEqual({});
    expect(validateRegistration({ email: 'asha', password: 'short', displayName: ' ' })).toEqual({
      email: expect.any(String),
      password: expect.any(String),
      displayName: expect.any(String),
    });
    // 25 three-byte characters: 75 bytes.
    expect(
      validateRegistration({ email: 'a@b.co', password: '€'.repeat(25), displayName: 'A' })
        .password,
    ).toBe('At most 72 characters');
  });
});

describe('demo backend accounts', () => {
  const backend = () => new DemoBackend(seed as DemoSeed, () => new Date(NOW));
  const freeSpace = (b: DemoBackend) => data(b.spacesOn(1)).filter((s) => s.status === 'FREE');
  const body = (spaceId: number) => ({
    spaceId,
    driverName: 'Asha',
    plate: 'UP16AB1234',
    minutes: 30,
  });

  it('signs up, signs in and lists only the account’s reservations', () => {
    const b = backend();
    const signUp = data(
      demoBaseQuery(b, {
        url: '/api/auth/register',
        method: 'POST',
        body: { email: 'Asha@Example.com', password: 'correct horse', displayName: 'Asha' },
      }) as DemoResult<AuthResponse>,
    );
    expect(signUp.user).toMatchObject({ email: 'asha@example.com', role: 'USER' });

    const signIn = b.login({ email: 'ASHA@example.com', password: 'correct horse' });
    const token = data(signIn).token;
    const [first, second] = freeSpace(b);
    const mine = data(b.reserve(body(first!.id), token));
    b.reserve(body(second!.id)); // a guest's

    expect(data(b.myReservations(token)).map((r) => r.id)).toEqual([mine.id]);
    expect(status(b.myReservations(undefined))).toBe(401);
  });

  it('rejects a taken email, a wrong password and an unknown token', () => {
    const b = backend();
    const account = { email: 'asha@example.com', password: 'correct horse', displayName: 'Asha' };
    b.register(account);
    expect(status(b.register(account))).toBe(409);
    expect(status(b.login({ email: account.email, password: 'wrong' }))).toBe(401);
    expect(status(b.reserve(body(freeSpace(b)[0]!.id), 'demo.99.forged'))).toBe(401);
  });

  it('lets only the owner cancel a signed-in reservation', () => {
    const b = backend();
    const asha = data(b.register({ email: 'a@x.dev', password: 'password1', displayName: 'A' }));
    const ravi = data(b.register({ email: 'r@x.dev', password: 'password1', displayName: 'R' }));
    const id = data(b.reserve(body(freeSpace(b)[0]!.id), asha.token)).id;

    expect(status(b.cancel(id))).toBe(403);
    expect(status(b.cancel(id, ravi.token))).toBe(403);
    expect(status(b.cancel(id, asha.token))).toBe(200);
  });
});

describe('account UI', () => {
  beforeEach(() => localStorage.clear());

  it('creates an account in demo mode and shows the account menu', async () => {
    const user = userEvent.setup();
    const store = makeStore({ connection: { mode: 'demo', socket: 'idle', nextRetryAt: null } });
    render(
      <Provider store={store}>
        <MemoryRouter>
          <AccountButton />
        </MemoryRouter>
      </Provider>,
    );

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('tab', { name: 'Create account' }));
    await user.type(within(dialog).getByLabelText(/your name/i), 'Asha');
    await user.type(within(dialog).getByLabelText(/email/i), `asha${Date.now()}@example.com`);
    await user.type(within(dialog).getByLabelText(/password/i), 'correct horse');
    await user.click(within(dialog).getByRole('button', { name: 'Create account' }));

    expect(
      await screen.findByRole('button', { name: 'Account menu for Asha' }),
    ).toBeInTheDocument();
    expect(store.getState().auth.session?.origin).toBe('demo');
  });

  it('shows sign-in errors from the backend', async () => {
    const user = userEvent.setup();
    render(
      <Provider
        store={makeStore({ connection: { mode: 'demo', socket: 'idle', nextRetryAt: null } })}
      >
        <MemoryRouter>
          <AccountButton />
        </MemoryRouter>
      </Provider>,
    );

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/email/i), 'nobody@example.com');
    await user.type(within(dialog).getByLabelText(/password/i), 'wrong password');
    await user.click(within(dialog).getByRole('button', { name: 'Sign in' }));

    expect(await within(dialog).findByText('Email or password is incorrect.')).toBeInTheDocument();
  });

  it('locks the live simulator for everyone but an admin', async () => {
    const store = makeStore({
      connection: { mode: 'live', socket: 'connected', nextRetryAt: null },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ enabled: true, eventsPerSecond: 2 }), {
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    const { unmount } = render(
      <Provider store={store}>
        <SimulatorPage />
      </Provider>,
    );
    expect(await screen.findByText(/only an admin can change it/)).toBeInTheDocument();
    expect(screen.getByRole('switch')).toBeDisabled();
    unmount();

    store.dispatch(
      signedIn({
        response: { ...response('ADMIN'), expiresAt: new Date(Date.now() + 60_000).toISOString() },
        origin: 'live',
      }),
    );
    render(
      <Provider store={store}>
        <SimulatorPage />
      </Provider>,
    );
    expect(await screen.findByRole('switch')).toBeEnabled();
    expect(screen.queryByText(/only an admin can change it/)).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
