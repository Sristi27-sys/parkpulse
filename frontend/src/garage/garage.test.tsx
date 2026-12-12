import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router';
import { makeStore } from '../app/store';
import { DemoBackend, type DemoResult, type DemoSeed } from '../demo/demoBackend';
import seed from '../demo/seed.json';
import AdminPage from '../pages/AdminPage';
import GaragesPage from '../pages/GaragesPage';
import { availability } from './occupancy';

// Leaflet needs a real layout engine; the page's list and actions are what is tested here.
vi.mock('./GarageMap', () => ({ default: () => <div data-testid="garage-map" /> }));

function data<T>(result: DemoResult<T>): T {
  if ('error' in result) throw new Error(`expected data, got ${JSON.stringify(result.error)}`);
  return result.data;
}

const demo = { mode: 'demo', socket: 'idle', nextRetryAt: null } as const;

describe('garages', () => {
  it('rates how easy it is to find a space', () => {
    expect(availability({ free: 40, occupied: 60, reserved: 0, total: 100 })).toBe('plenty');
    expect(availability({ free: 20, occupied: 80, reserved: 0, total: 100 })).toBe('filling');
    expect(availability({ free: 5, occupied: 95, reserved: 0, total: 100 })).toBe('full');
    expect(availability(undefined)).toBeUndefined();
  });

  it('seeds three garages, with their own space codes and rates', () => {
    const b = new DemoBackend(seed as DemoSeed);
    expect(data(b.garages()).map((g) => g.city)).toEqual(['Noida', 'Gurugram', 'New Delhi']);
    const cyberHub = data(b.levels(2));
    expect(cyberHub).toHaveLength(1);
    expect(data(b.spacesOn(cyberHub[0]!.id))[0]?.code).toBe('C1-A01');
    expect(data(b.summary(3)).totals.total).toBe(120);
    expect(data(b.rates(2)).find((r) => r.spaceType === 'STANDARD')?.paisePerHour).toBe(6000);
  });

  it('counts a garage’s bookings and takings, and applies new rates to new quotes', () => {
    const b = new DemoBackend(seed as DemoSeed);
    const space = data(b.spacesOn(3)).find((s) => s.status === 'FREE' && s.type === 'STANDARD')!;
    const r = data(
      b.reserve({ spaceId: space.id, driverName: 'A', plate: 'HR26AB1234', minutes: 60 }),
    );
    const paid = data(b.pay(r.id, 'UPI'));

    expect(data(b.adminStats(2))).toEqual({
      garageId: 2,
      bookingsToday: 1,
      activeHolds: 1,
      scheduled: 0,
      paidToday: 1,
      revenuePaiseToday: paid.amountPaise,
    });
    expect(data(b.adminStats(1)).bookingsToday).toBe(0);

    data(b.updateRates(2, [{ spaceType: 'STANDARD', paisePerHour: 7500 }]));
    expect(data(b.quote(space.id, 60)).amountPaise).toBe(7500);
    const tooLow = b.updateRates(2, [{ spaceType: 'EV', paisePerHour: 50 }]);
    expect('error' in tooLow && tooLow.error.status).toBe(400);
    // The shared seed is untouched.
    expect(data(new DemoBackend(seed as DemoSeed).rates(2))[0]?.paisePerHour).not.toBe(7500);
  });

  it('opens a garage’s live map from the list', async () => {
    const store = makeStore({ connection: demo, garage: { garageId: 1 } });
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/garages']}>
          <Routes>
            <Route path="/garages" element={<GaragesPage />} />
            <Route path="/" element={<p>Live map page</p>} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );
    const card = await screen.findByLabelText('Cyber Hub');
    expect(await within(card).findByText(/spaces free/)).toBeInTheDocument();

    await userEvent.click(within(card).getByRole('button', { name: 'Open live map' }));

    expect(store.getState().garage.garageId).toBe(2);
    expect(screen.getByText('Live map page')).toBeInTheDocument();
  });
});

describe('admin page', () => {
  function renderAdmin(store: ReturnType<typeof makeStore>) {
    render(
      <Provider store={store}>
        <MemoryRouter>
          <AdminPage />
        </MemoryRouter>
      </Provider>,
    );
  }

  it('is locked on the live API unless signed in as the admin', () => {
    renderAdmin(
      makeStore({
        connection: { mode: 'live', socket: 'idle', nextRetryAt: null },
        auth: { session: null },
      }),
    );
    expect(screen.getByText(/Only the admin can see this page/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save rates' })).not.toBeInTheDocument();
  });

  it('shows today’s figures and saves new rates in demo mode', async () => {
    renderAdmin(makeStore({ connection: demo, garage: { garageId: 3 } }));
    expect(await screen.findByLabelText('Takings today')).toBeInTheDocument();

    const standard = await screen.findByRole('spinbutton', { name: 'Standard' });
    await userEvent.clear(standard);
    expect(screen.getByRole('button', { name: 'Save rates' })).toBeDisabled();
    await userEvent.type(standard, '55');
    await userEvent.click(screen.getByRole('button', { name: 'Save rates' }));

    expect(await screen.findByText('Rates saved.')).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Standard' })).toHaveValue(55);
  });
});
