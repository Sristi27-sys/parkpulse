import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Quote } from '../api/types';
import { makeStore } from '../app/store';
import { DemoBackend, type DemoResult, type DemoSeed } from '../demo/demoBackend';
import { seededRandom } from '../demo/demoSimulator';
import seed from '../demo/seed.json';
import AdminPage from '../pages/AdminPage';
import { adjust, DEFAULT_DEMAND_PRICING, demandAt, demandNote, demandProblems } from './demand';

function data<T>(result: DemoResult<T>): T {
  if ('error' in result) throw new Error(`expected data, got ${JSON.stringify(result.error)}`);
  return result.data;
}

const QUOTE: Quote = {
  spaceId: 1,
  spaceType: 'STANDARD',
  minutes: 60,
  paisePerHour: 6000,
  amountPaise: 6000,
  basePaisePerHour: 5000,
  demandTier: 'BUSY',
  adjustmentPercent: 20,
  demandPercent: 74.6,
  passNumber: null,
};

describe('demand pricing', () => {
  it('picks the tier as the API does', () => {
    const rule = DEFAULT_DEMAND_PRICING;
    expect(demandAt(rule, 10)).toEqual({ tier: 'QUIET', percent: -10 });
    expect(demandAt(rule, 30)).toEqual({ tier: 'NORMAL', percent: 0 });
    expect(demandAt(rule, 70)).toEqual({ tier: 'BUSY', percent: 20 });
    expect(demandAt(rule, 95)).toEqual({ tier: 'FULL', percent: 40 });
    expect(demandAt({ ...rule, enabled: false }, 95)).toEqual({ tier: 'NORMAL', percent: 0 });
    expect(adjust(5000, 20)).toBe(6000);
    expect(adjust(3333, -10)).toBe(3000);
    expect(adjust(4999, 15)).toBe(5749);
  });

  it('keeps the tiers in order', () => {
    expect(demandProblems(DEFAULT_DEMAND_PRICING)).toEqual({});
    expect(demandProblems({ ...DEFAULT_DEMAND_PRICING, busyFrom: 95, fullSurcharge: 10 })).toEqual({
      busyFrom: 'below full',
      fullSurcharge: 'busy surcharge to 100',
    });
    expect(demandProblems({ ...DEFAULT_DEMAND_PRICING, quietDiscount: 2.5 })).toEqual({
      quietDiscount: 'a whole number',
    });
  });

  it('explains a price that moved, and says nothing at the usual rate', () => {
    expect(demandNote(QUOTE, false)).toBe('Busy (75% full now): +20% on the usual ₹50/h');
    expect(
      demandNote(
        { ...QUOTE, demandTier: 'QUIET', adjustmentPercent: -10, demandPercent: 12 },
        true,
      ),
    ).toBe('Quiet (expected 12% full then): 10% off on the usual ₹50/h');
    expect(demandNote({ ...QUOTE, demandTier: 'NORMAL', adjustmentPercent: 0 }, false)).toBeNull();
  });

  it('prices demo bookings now and later by occupancy', () => {
    // 09:30 IST.
    const now = new Date('2026-12-12T04:00:00.000Z');
    const b = new DemoBackend(seed as DemoSeed, () => now, seededRandom(1));
    const space = data(b.spacesOn(1)).find((s) => s.status === 'FREE')!;
    const status = data(b.adminDemandPricing(1));
    const base = data(b.rates(1)).find((r) => r.spaceType === space.type)!.paisePerHour;

    const quote = data(b.quote(space.id, 60));
    expect(quote.demandPercent).toBe(status.occupancyNow);
    expect(quote.demandTier).toBe(status.now.tier);
    expect(quote.paisePerHour).toBe(adjust(base, status.now.percent));

    // Everything counts as nearly full: +40%, and a booking keeps the quoted price.
    data(
      b.updateDemandPricing(1, {
        ...DEFAULT_DEMAND_PRICING,
        quietBelow: 1,
        busyFrom: 2,
        fullFrom: 3,
      }),
    );
    const dear = data(b.quote(space.id, 60));
    if (status.occupancyNow >= 3) {
      expect(dear.demandTier).toBe('FULL');
      expect(dear.paisePerHour).toBe(adjust(base, 40));
    }
    const booked = data(
      b.reserve({ spaceId: space.id, driverName: 'A', plate: 'HR26AB0001', minutes: 60 }),
    );
    expect(booked.amountPaise).toBe(data(b.quote(space.id, 60)).amountPaise);

    // Three hours ahead: the forecast for that hour, not the occupancy now.
    const at = new Date(now.getTime() + 3 * 3_600_000);
    const later = data(b.quote(space.id, 60, at.toISOString()));
    const expected = data(b.forecast(1, 3)).hours[2]!.percent;
    expect(later.demandPercent).toBe(Math.round(expected * 10) / 10);

    const refused = b.updateDemandPricing(1, { ...DEFAULT_DEMAND_PRICING, fullFrom: 101 });
    expect('error' in refused && refused.error.status).toBe(400);
  });

  it('lets the admin change the tiers', async () => {
    const store = makeStore({
      connection: { mode: 'demo', socket: 'idle', nextRetryAt: null },
      garage: { garageId: 3 },
    });
    render(
      <Provider store={store}>
        <MemoryRouter>
          <AdminPage />
        </MemoryRouter>
      </Provider>,
    );
    expect(await screen.findByLabelText('Demand now')).toHaveTextContent(/Right now: \d+% full/);
    const card = screen.getByRole('heading', { name: 'Demand pricing' }).closest('form')!;
    const save = within(card).getByRole('button', { name: 'Save demand pricing' });

    const full = within(card).getByLabelText('Nearly full: Surcharge (%)');
    await userEvent.clear(full);
    await userEvent.type(full, '5');
    expect(within(card).getByText('busy surcharge to 100')).toBeInTheDocument();
    expect(save).toBeDisabled();

    await userEvent.clear(full);
    await userEvent.type(full, '50');
    await userEvent.click(save);
    expect(await within(card).findByText('Demand pricing saved.')).toBeInTheDocument();
    await waitFor(() => expect(full).toHaveValue(50));
  });
});
