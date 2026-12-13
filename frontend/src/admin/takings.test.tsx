import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { makeStore } from '../app/store';
import { DemoBackend, type DemoResult, type DemoSeed } from '../demo/demoBackend';
import seed from '../demo/seed.json';
import { garageDate } from '../demo/time';
import AdminPage from '../pages/AdminPage';
import { dayLabel, monthLabel, shiftMonth } from './months';

function data<T>(result: DemoResult<T>): T {
  if ('error' in result) throw new Error(`expected data, got ${JSON.stringify(result.error)}`);
  return result.data;
}

describe('takings by month', () => {
  it('steps and names months', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(monthLabel('2026-12')).toBe('December 2026');
    expect(dayLabel('2026-12-05')).toBe('5 Dec');
  });

  it('keeps every payment, day by day, in the demo backend', () => {
    const b = new DemoBackend(seed as DemoSeed);
    const free = data(b.spacesOn(3)).filter((s) => s.status === 'FREE');
    const pay = (i: number) => {
      const r = data(
        b.reserve({ spaceId: free[i]!.id, driverName: 'A', plate: `HR26AB000${i}`, minutes: 60 }),
      );
      return data(b.pay(r.id, 'UPI'));
    };
    const first = pay(0);
    const second = pay(1);

    const thisMonth = garageDate(new Date()).slice(0, 7);
    const month = data(b.adminTakings(2));
    expect(month.month).toBe(thisMonth);
    expect(month.paid).toBe(2);
    expect(month.revenuePaise).toBe(first.amountPaise + second.amountPaise);
    expect(month.days.filter((d) => d.paid > 0)).toEqual([
      { date: garageDate(new Date()), paid: 2, revenuePaise: month.revenuePaise },
    ]);
    expect(month.days.length).toBeGreaterThanOrEqual(28);

    // Another garage and an earlier month have nothing; a later or malformed month is refused.
    expect(data(b.adminTakings(1)).paid).toBe(0);
    expect(data(b.adminTakings(2, shiftMonth(thisMonth, -1))).paid).toBe(0);
    const future = b.adminTakings(2, shiftMonth(thisMonth, 1));
    expect('error' in future && future.error.status).toBe(400);
    const malformed = b.adminTakings(2, 'December');
    expect('error' in malformed && malformed.error.status).toBe(400);
  });

  it('shows the month’s takings on the admin page and moves between months', async () => {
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
    const thisMonth = garageDate(new Date()).slice(0, 7);
    const total = await screen.findByLabelText(`Takings in ${monthLabel(thisMonth)}`);
    await waitFor(() => expect(total).toHaveTextContent('₹0'));
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();

    const card = screen.getByRole('heading', { name: 'Takings by month' }).closest('.MuiCard-root');
    await userEvent.click(
      within(card as HTMLElement).getByRole('button', { name: 'Show as table' }),
    );
    expect(screen.getByRole('table')).toHaveTextContent('No takings in this month.');

    await userEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    const previous = monthLabel(shiftMonth(thisMonth, -1));
    expect(await screen.findByLabelText(`Takings in ${previous}`)).toHaveTextContent('₹0');
    expect(screen.getByText('No takings in this month.', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next month' })).toBeEnabled();
  });
});
