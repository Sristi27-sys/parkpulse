import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeStore } from '../app/store';
import { DEFAULT_DEMAND_PRICING } from '../billing/demand';
import { DemoBackend, type DemoResult, type DemoSeed } from '../demo/demoBackend';
import { seededRandom } from '../demo/demoSimulator';
import seed from '../demo/seed.json';
import AdminPage from '../pages/AdminPage';
import { demandChanges, rateChanges, simulatorChange } from './activityText';
import { busiest, rampIndex } from './busyHours';

function data<T>(result: DemoResult<T>): T {
  if ('error' in result) throw new Error(`expected data, got ${JSON.stringify(result.error)}`);
  return result.data;
}

// 09:30 IST on Saturday 12 December 2026.
const NOW = new Date('2026-12-12T04:00:00.000Z');
const backend = () => new DemoBackend(seed as DemoSeed, () => NOW, seededRandom(1));

afterEach(() => vi.restoreAllMocks());

describe('admin activity wording', () => {
  it('matches the API', () => {
    expect(
      rateChanges(
        [{ spaceType: 'STANDARD', paisePerHour: 6000 }],
        [
          { spaceType: 'STANDARD', paisePerHour: 7550 },
          { spaceType: 'EV', paisePerHour: 9000 },
        ],
      ),
    ).toBe('Standard ₹60 → ₹75.50 an hour, EV charging ₹90 an hour');
    expect(
      rateChanges(
        [{ spaceType: 'EV', paisePerHour: 100 }],
        [{ spaceType: 'EV', paisePerHour: 100 }],
      ),
    ).toBe('');
    const rule = DEFAULT_DEMAND_PRICING;
    expect(demandChanges(rule, { ...rule, busyFrom: 75, busySurcharge: 25 })).toBe(
      'busy from 70% → 75%, busy surcharge 20% → 25%',
    );
    expect(demandChanges(rule, { ...rule, enabled: false })).toBe('turned off');
    expect(
      simulatorChange(
        { enabled: true, eventsPerSecond: 2 },
        { enabled: false, eventsPerSecond: 2 },
      ),
    ).toBe('paused');
    expect(
      simulatorChange({ enabled: true, eventsPerSecond: 2 }, { enabled: true, eventsPerSecond: 5 }),
    ).toBe('2 → 5 events a second');
  });
});

describe('demo admin extras', () => {
  it('logs changes newest first, by garage', () => {
    const b = backend();
    data(b.updateRates(2, [{ spaceType: 'STANDARD', paisePerHour: 7500 }]));
    data(b.updateRates(2, [{ spaceType: 'STANDARD', paisePerHour: 7500 }]));
    data(b.updateDemandPricing(1, { ...DEFAULT_DEMAND_PRICING, enabled: false }));
    data(b.updateSimulator({ enabled: false, eventsPerSecond: 2 }));

    const log = data(b.adminActivity());
    expect(log.map((e) => [e.action, e.garageName, e.summary])).toEqual([
      ['SIMULATOR', null, 'Simulator: paused'],
      ['DEMAND_PRICING', 'Central Plaza', 'Demand pricing: turned off'],
      ['RATES', 'Cyber Hub', 'Rates: Standard ₹60 → ₹75 an hour'],
    ]);
  });

  it('exports the month’s paid bookings as CSV', () => {
    const b = backend();
    const space = data(b.spacesOn(3)).find((s) => s.status === 'FREE')!;
    const r = data(
      b.reserve({ spaceId: space.id, driverName: 'Asha', plate: 'HR26AB0001', minutes: 60 }),
    );
    const paid = data(b.pay(r.id, 'UPI'));

    const lines = data(b.adminTakingsCsv(2)).split('\r\n');
    expect(lines[0]).toBe(
      'receipt_number,paid_at,space,space_type,starts_at,minutes,amount_inr,gst_inr,method',
    );
    expect(lines[1]).toBe(
      [
        paid.receiptNumber,
        '2026-12-12 09:30',
        space.code,
        space.type,
        '2026-12-12 09:30',
        '60',
        (paid.amountPaise / 100).toFixed(2),
        (Math.round((paid.amountPaise * 18) / 118) / 100).toFixed(2),
        'UPI',
      ].join(','),
    );
    expect(lines.slice(2)).toEqual(['']);
    expect(data(b.adminTakingsCsv(1)).split('\r\n')).toHaveLength(2);
  });

  it('averages busy hours by weekday', () => {
    const b = backend();
    const busy = data(b.adminBusyHours(1, 1));
    expect(busy.cells).toHaveLength(168);
    expect(busy.basedOnDays).toBe(7);
    expect(busy.cells.every((c) => c.percent !== null)).toBe(true);
    const top = busiest(busy.cells)!;
    expect(top.percent).toBe(Math.max(...busy.cells.map((c) => c.percent!)));
    const refused = b.adminBusyHours(1, 9);
    expect('error' in refused && refused.error.status).toBe(400);
    expect([rampIndex(0), rampIndex(14.3), rampIndex(50), rampIndex(100)]).toEqual([0, 1, 3, 6]);
  });

  it('shows the heatmap, downloads the CSV and lists activity on the admin page', async () => {
    const store = makeStore({
      connection: { mode: 'demo', socket: 'idle', nextRetryAt: null },
      garage: { garageId: 3 },
    });
    const created = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:csv');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clicked = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    render(
      <Provider store={store}>
        <MemoryRouter>
          <AdminPage />
        </MemoryRouter>
      </Provider>,
    );

    expect(
      await screen.findByRole('img', { name: /Heatmap of average occupancy/ }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Last week' }));
    expect(await screen.findByText(/from 7 days with data/)).toBeInTheDocument();
    const busy = screen.getByRole('heading', { name: 'Busiest hours' }).closest('.MuiCard-root')!;
    await userEvent.click(
      within(busy as HTMLElement).getByRole('button', { name: 'Show as table' }),
    );
    const table = screen.getByRole('table', { name: 'Average occupancy by hour and weekday' });
    expect(within(table).getAllByRole('row')).toHaveLength(25);

    await userEvent.click(await screen.findByRole('button', { name: 'Download CSV' }));
    await waitFor(() => expect(clicked).toHaveBeenCalled());
    const blob = created.mock.calls[0]![0] as Blob;
    expect(await blob.text()).toMatch(/^receipt_number,paid_at,/);

    expect(await screen.findByText('No changes yet.')).toBeInTheDocument();
    const rates = screen.getByRole('heading', { name: 'Hourly rates' }).closest('form')!;
    const standard = within(rates).getByLabelText('Standard');
    await userEvent.clear(standard);
    await userEvent.type(standard, '99');
    await userEvent.click(within(rates).getByRole('button', { name: 'Save rates' }));
    const log = await screen.findByRole('list', { name: 'Admin activity' });
    expect(log).toHaveTextContent(/Rates: Standard ₹\d+ → ₹99 an hour/);
    expect(log).toHaveTextContent('You (demo)');
  });
});
