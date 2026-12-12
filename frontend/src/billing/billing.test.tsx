import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { Reservation } from '../api/types';
import { makeStore } from '../app/store';
import { demoBackend, DemoBackend, type DemoResult, type DemoSeed } from '../demo/demoBackend';
import seed from '../demo/seed.json';
import { rupees } from '../format';
import ReceiptPage from '../pages/ReceiptPage';
import { PayDialog } from './PayDialog';
import { amountFor, gstIn } from './pricing';

function data<T>(result: DemoResult<T>): T {
  if ('error' in result) throw new Error(`expected data, got ${JSON.stringify(result.error)}`);
  return result.data;
}

describe('pricing', () => {
  it.each([
    [4000, 60, 4000],
    [4000, 45, 3000],
    [4000, 20, 1400],
    [6000, 15, 1500],
  ])('%i paise/h for %i min costs %i paise', (perHour, minutes, expected) => {
    expect(amountFor(perHour, minutes)).toBe(expected);
  });

  it('matches the API on GST and formats rupees', () => {
    expect(gstIn(2000)).toBe(305);
    expect(gstIn(11800)).toBe(1800);
    expect(rupees(2000)).toBe('₹20');
    expect(rupees(1350)).toBe('₹13.50');
    expect(rupees(150000)).toBe('₹1,500');
  });
});

describe('demo checkout', () => {
  const backend = () => new DemoBackend(seed as DemoSeed, () => new Date('2026-12-12T04:00:00Z'));
  const standard = (b: DemoBackend) =>
    data(b.spacesOn(1)).find((s) => s.status === 'FREE' && s.type === 'STANDARD')!;

  it('prices a booking, takes a payment, issues a receipt and refunds on cancel', () => {
    const b = backend();
    const space = standard(b);
    expect(data(b.quote(space.id, 90)).amountPaise).toBe(6000);

    const r = data(
      b.reserve({ spaceId: space.id, driverName: 'A', plate: 'UP16AB1234', minutes: 30 }),
    );
    expect(r).toMatchObject({ amountPaise: 2000, paymentStatus: 'UNPAID', receiptNumber: null });
    expect('error' in b.receipt(r.id)).toBe(true);

    const paid = data(b.pay(r.id, 'UPI'));
    expect(paid.receiptNumber).toBe(`PP-20261212-${String(r.id).padStart(6, '0')}`);
    expect('error' in b.pay(r.id, 'CARD')).toBe(true);
    expect(data(b.receipt(r.id))).toMatchObject({ totalPaise: 2000, gstPaise: 305, method: 'UPI' });

    b.cancel(r.id);
    expect(data(b.receipt(r.id)).paymentStatus).toBe('REFUNDED');
  });
});

describe('checkout UI', () => {
  const demoStore = () =>
    makeStore({ connection: { mode: 'demo', socket: 'idle', nextRetryAt: null } });

  function freshReservation(): Reservation {
    const spaces = data(demoBackend.spacesOn(2));
    const space = spaces.find((s) => s.status === 'FREE' && s.type === 'STANDARD')!;
    return data(
      demoBackend.reserve({
        spaceId: space.id,
        driverName: 'Asha',
        plate: 'UP16AB1234',
        minutes: 30,
      }),
    );
  }

  it('pays with the chosen method without asking for any payment details', async () => {
    const reservation = freshReservation();
    const onPaid = vi.fn();
    render(
      <Provider store={demoStore()}>
        <PayDialog reservation={reservation} onClose={vi.fn()} onPaid={onPaid} />
      </Provider>,
    );
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).queryAllByRole('textbox')).toHaveLength(0);

    await userEvent.setup().click(within(dialog).getByLabelText('Card'));
    await userEvent.setup().click(within(dialog).getByRole('button', { name: 'Pay ₹20' }));

    await vi.waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1));
    expect(onPaid.mock.calls[0]?.[0]).toMatchObject({ paymentStatus: 'PAID' });
  });

  it('shows the receipt with the GST split', async () => {
    const reservation = freshReservation();
    data(demoBackend.pay(reservation.id, 'WALLET'));
    render(
      <Provider store={demoStore()}>
        <MemoryRouter initialEntries={[`/receipt/${reservation.id}`]}>
          <Routes>
            <Route path="/receipt/:id" element={<ReceiptPage />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    expect(await screen.findByRole('heading', { name: 'Receipt' })).toBeInTheDocument();
    expect(screen.getByText(/^PP-\d{8}-\d{6}$/)).toBeInTheDocument();
    expect(screen.getByText('CGST 9%')).toBeInTheDocument();
    expect(screen.getByText('₹16.95')).toBeInTheDocument(); // 20.00 - 3.05 GST
    expect(screen.getByText('₹20')).toBeInTheDocument();
  });
});
