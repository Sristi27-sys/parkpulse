import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { makeStore } from '../app/store';
import { signedIn } from '../auth/authSlice';
import { demoBackend, DemoBackend, type DemoResult, type DemoSeed } from '../demo/demoBackend';
import { seededRandom } from '../demo/demoSimulator';
import seed from '../demo/seed.json';
import ReservationsPage from '../pages/ReservationsPage';

function data<T>(result: DemoResult<T>): T {
  if ('error' in result) throw new Error(`expected data, got ${JSON.stringify(result.error)}`);
  return result.data;
}

function status(result: DemoResult<unknown>): number {
  return 'error' in result ? result.error.status : 200;
}

// 09:30 IST on 12 December 2026.
const NOW = new Date('2026-12-12T04:00:00.000Z');

describe('monthly passes in the demo backend', () => {
  it('make that car’s bookings at that garage free this month', () => {
    const b = new DemoBackend(seed as DemoSeed, () => NOW, seededRandom(1));
    const { token } = data(
      b.register({ email: 'pia@example.com', password: 'correct horse', displayName: 'Pia' }),
    );
    expect(data(b.passPrice(2)).pricePaise).toBe(6000 * 50);

    const pass = data(
      b.buyPass({ garageId: 2, plate: 'hr26 ps-0001', month: '2026-12', method: 'UPI' }, token),
    );
    expect(pass).toMatchObject({ passNumber: 'PASS-202612-000001', plate: 'HR26PS0001' });
    expect(data(b.myPasses(token))).toHaveLength(1);

    const space = data(b.spacesOn(3)).find((s) => s.status === 'FREE')!;
    const quote = data(b.quote(space.id, 60, undefined, 'HR26 PS 0001'));
    expect(quote).toMatchObject({ amountPaise: 0, passNumber: pass.passNumber });
    expect(data(b.quote(space.id, 60, undefined, 'HR26PS0002')).amountPaise).toBeGreaterThan(0);

    // A guest booking for the car is covered too, and says so on the receipt.
    const booking = data(
      b.reserve({ spaceId: space.id, driverName: 'Pia', plate: 'HR26PS0001', minutes: 60 }),
    );
    expect(booking).toMatchObject({ amountPaise: 0, paymentStatus: 'PAID' });
    expect(data(b.receipt(booking.id)).method).toBe('PASS');

    const month = data(b.adminTakings(2));
    expect(month).toMatchObject({ paid: 0, passesSold: 1, passRevenuePaise: 300000 });
    expect(data(b.adminTakingsCsv(2))).toContain(
      `${pass.passNumber},2026-12-12 09:30,,MONTHLY_PASS,2026-12-01 00:00,,3000.00,457.63,UPI`,
    );
  });

  it('refuses a duplicate, a past month, a guest and paying by pass', () => {
    const b = new DemoBackend(seed as DemoSeed, () => NOW, seededRandom(1));
    const { token } = data(
      b.register({ email: 'pia@example.com', password: 'correct horse', displayName: 'Pia' }),
    );
    const buy = (month: string, method = 'UPI', who: string | null = token) =>
      b.buyPass({ garageId: 1, plate: 'DL01AB1234', month, method } as never, who ?? undefined);
    expect(status(buy('2026-12'))).toBe(200);
    expect(status(buy('2026-12'))).toBe(409);
    expect(status(buy('2026-11'))).toBe(400);
    expect(status(buy('2027-01', 'PASS'))).toBe(400);
    expect(status(buy('2027-01'))).toBe(200);
    expect(status(buy('2027-01', 'UPI', null))).toBe(401);

    data(b.updatePassPrice(1, 150000));
    expect(data(b.adminActivity())[0]!.summary).toBe('Monthly pass: ₹2000 → ₹1500');
  });
});

describe('buying a pass', () => {
  it('lists the pass on the reservations page', async () => {
    const store = makeStore({
      connection: { mode: 'demo', socket: 'idle', nextRetryAt: null },
      garage: { garageId: 3 },
    });
    const auth = data(
      demoBackend.register({
        email: `pass-${Date.now()}@example.com`,
        password: 'correct horse',
        displayName: 'Pia',
      }),
    );
    store.dispatch(signedIn({ response: auth, origin: 'demo' }));
    render(
      <Provider store={store}>
        <MemoryRouter>
          <ReservationsPage />
        </MemoryRouter>
      </Provider>,
    );

    const section = await screen.findByRole('region', { name: 'Monthly passes' });
    await userEvent.click(within(section).getByRole('button', { name: 'Buy a pass' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.clear(within(dialog).getByLabelText('Number plate'));
    await userEvent.type(within(dialog).getByLabelText('Number plate'), 'dl3c ab 1234');
    await userEvent.click(await within(dialog).findByRole('button', { name: /^Pay ₹/ }));

    expect(await within(section).findByText(/Pass PASS-\d{6}-\d{6} bought/)).toBeInTheDocument();
    expect(await within(section).findByText(/· DL3CAB1234$/)).toBeInTheDocument();
    expect(within(section).getByText('In use')).toBeInTheDocument();
  });
});
