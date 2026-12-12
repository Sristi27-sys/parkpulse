import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { Reservation } from '../api/types';
import { makeStore } from '../app/store';
import { demoBackend, DemoBackend, type DemoResult, type DemoSeed } from '../demo/demoBackend';
import seed from '../demo/seed.json';
import CheckInPage from '../pages/CheckInPage';
import { checkInUrl, codeFromScan, formatCode } from './checkInUrl';
import { PassDialog } from './PassDialog';

function data<T>(result: DemoResult<T>): T {
  if ('error' in result) throw new Error(`expected data, got ${JSON.stringify(result.error)}`);
  return result.data;
}

describe('check-in codes', () => {
  it('builds the hash-routed check-in link for the current host', () => {
    const location = {
      origin: 'https://sristi27-sys.github.io',
      pathname: '/parkpulse/',
    } as Location;
    expect(checkInUrl('ABCD2345', location)).toBe(
      'https://sristi27-sys.github.io/parkpulse/#/check-in?code=ABCD2345',
    );
  });

  it('reads a code from a scanned link or typed text', () => {
    expect(codeFromScan('https://x.dev/parkpulse/#/check-in?code=ABCD2345')).toBe('ABCD2345');
    expect(codeFromScan(' abcd-2345 ')).toBe('ABCD2345');
    expect(codeFromScan('https://example.com/something-else')).toBeNull();
    expect(codeFromScan('ABCD0123')).toBeNull(); // 0 and 1 are never used
    expect(formatCode('ABCD2345')).toBe('ABCD-2345');
  });
});

describe('demo check-in', () => {
  it('checks the car in once, parking it in its space', () => {
    const b = new DemoBackend(seed as DemoSeed);
    const space = data(b.spacesOn(1)).find((s) => s.status === 'FREE')!;
    const r = data(
      b.reserve({ spaceId: space.id, driverName: 'A', plate: 'UP16AB1234', minutes: 30 }),
    );
    expect(r.checkInCode).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);

    expect(data(b.byCheckInCode(formatCode(r.checkInCode).toLowerCase())).id).toBe(r.id);
    expect(data(b.checkIn(r.checkInCode)).status).toBe('FULFILLED');
    expect(data(b.spacesOn(1)).find((s) => s.id === space.id)?.status).toBe('OCCUPIED');
    const again = b.checkIn(r.checkInCode);
    expect('error' in again && again.error.data.detail).toBe(
      'This pass has already been used to check in.',
    );
  });

  it('refuses a pass for a slot that starts later', () => {
    const b = new DemoBackend(seed as DemoSeed);
    const space = data(b.spacesOn(1)).find((s) => s.status === 'FREE')!;
    const r = data(
      b.reserve({
        spaceId: space.id,
        driverName: 'A',
        plate: 'UP16AB1234',
        minutes: 30,
        startsAt: new Date(Date.now() + 3 * 3_600_000).toISOString(),
      }),
    );
    const early = b.checkIn(r.checkInCode);
    expect('error' in early && early.error.data.detail).toMatch(/^Too early/);
  });
});

describe('pass and check-in UI', () => {
  const demoStore = () =>
    makeStore({ connection: { mode: 'demo', socket: 'idle', nextRetryAt: null } });

  function fresh(): Reservation {
    const space = data(demoBackend.spacesOn(2)).find((s) => s.status === 'FREE')!;
    return data(
      demoBackend.reserve({
        spaceId: space.id,
        driverName: 'Asha',
        plate: 'UP16AB1234',
        minutes: 30,
      }),
    );
  }

  it('shows the pass with its QR code and readable code', async () => {
    const r = fresh();
    render(<PassDialog reservation={r} onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog');

    expect(within(dialog).getByLabelText('Check-in code')).toHaveTextContent(
      formatCode(r.checkInCode),
    );
    const qr = within(dialog).getByRole('img', { name: 'QR code for checking in' });
    await vi.waitFor(() =>
      expect(qr.querySelector('img')?.getAttribute('src')).toMatch(/^data:image\/svg\+xml/),
    );
    expect(within(dialog).getByRole('link', { name: 'Open check-in page' })).toHaveAttribute(
      'href',
      expect.stringContaining(`#/check-in?code=${r.checkInCode}`),
    );
  });

  it('finds the reservation from the link and checks in', async () => {
    const r = fresh();
    render(
      <Provider store={demoStore()}>
        <MemoryRouter initialEntries={[`/check-in?code=${r.checkInCode}`]}>
          <Routes>
            <Route path="/check-in" element={<CheckInPage />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Check in' }));
    expect(await screen.findByText(/Checked in\. Welcome! Park in/)).toBeInTheDocument();
  });
});
