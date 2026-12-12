import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { parkpulseApi } from '../api/parkpulseApi';
import type { Space } from '../api/types';
import { makeStore } from '../app/store';
import { demoBackend } from '../demo/demoBackend';
import { space } from '../test/fixtures';
import { ReserveDialog } from './ReserveDialog';
import { validateReservation } from './validation';

describe('validateReservation', () => {
  it('accepts a complete reservation', () => {
    expect(validateReservation({ driverName: 'Asha', plate: 'UP16 AB 1234', minutes: 30 })).toEqual(
      {},
    );
  });

  it('requires a name and a plate', () => {
    expect(validateReservation({ driverName: '  ', plate: '', minutes: 30 })).toEqual({
      driverName: expect.any(String),
      plate: expect.any(String),
    });
  });

  it.each(['AB1', 'UP16_AB_1234', 'A'.repeat(17), 'UP16<script>'])(
    'rejects the plate %s',
    (plate) => {
      expect(validateReservation({ driverName: 'Asha', plate, minutes: 30 }).plate).toBeDefined();
    },
  );

  it.each([14, 121, 30.5])('rejects %s minutes', (minutes) => {
    expect(
      validateReservation({ driverName: 'Asha', plate: 'UP16AB1234', minutes }).minutes,
    ).toBeDefined();
  });

  it('caps the name at 80 characters', () => {
    expect(
      validateReservation({ driverName: 'x'.repeat(81), plate: 'UP16AB1234', minutes: 30 })
        .driverName,
    ).toBeDefined();
  });
});

describe('ReserveDialog', () => {
  beforeEach(() => localStorage.clear());

  /** A seed space from the demo backend with the given status (the dialog watches it live). */
  function seedSpace(status: Space['status']): Space {
    const result = demoBackend.spacesOn(1);
    if (!('data' in result)) throw new Error('no demo spaces');
    const found = result.data.find((s) => s.status === status);
    if (!found) throw new Error(`no ${status} space in the demo seed`);
    return found;
  }

  function renderDialog(
    target: Space,
    store = makeStore({ connection: { mode: 'demo', socket: 'idle', nextRetryAt: null } }),
  ) {
    const onReserved = vi.fn();
    render(
      <Provider store={store}>
        <ReserveDialog space={target} onClose={vi.fn()} onReserved={onReserved} />
      </Provider>,
    );
    return { onReserved, dialog: screen.getByRole('dialog') };
  }

  async function fillIn(dialog: HTMLElement, name: string, plate: string) {
    const user = userEvent.setup();
    await user.clear(within(dialog).getByLabelText(/driver name/i));
    await user.type(within(dialog).getByLabelText(/driver name/i), name);
    await user.clear(within(dialog).getByLabelText(/number plate/i));
    await user.type(within(dialog).getByLabelText(/number plate/i), plate);
    return user;
  }

  it('shows field errors and does not submit an empty form', async () => {
    const user = userEvent.setup();
    const { onReserved, dialog } = renderDialog(seedSpace('FREE'));

    await user.click(within(dialog).getByRole('button', { name: 'Reserve' }));

    expect(within(dialog).getByText('Enter the driver’s name')).toBeInTheDocument();
    expect(within(dialog).getByText('Enter the number plate')).toBeInTheDocument();
    expect(onReserved).not.toHaveBeenCalled();
  });

  it('reserves the space, reports it and remembers the driver for next time', async () => {
    const target = seedSpace('FREE');
    const { onReserved, dialog } = renderDialog(target);
    // The price for the default 30 minutes (Rs 40/h standard, Rs 20/h accessible bays).
    expect(await within(dialog).findByLabelText('Price')).toHaveTextContent(
      target.type === 'ACCESSIBLE' ? '₹10' : '₹20',
    );

    const user = await fillIn(dialog, 'Asha', 'up16 ab 1234');
    await user.click(within(dialog).getByRole('button', { name: 'Reserve' }));

    await vi.waitFor(() => expect(onReserved).toHaveBeenCalledTimes(1));
    expect(onReserved.mock.calls[0]?.[0]).toMatchObject({
      spaceId: target.id,
      plate: 'UP16AB1234',
      status: 'ACTIVE',
    });
    expect(localStorage.getItem('parkpulse.driverName')).toBe('Asha');
  });

  it('warns as soon as the space is taken and offers the nearest free one, keeping the form', async () => {
    const taken = seedSpace('OCCUPIED');
    const { onReserved, dialog } = renderDialog(taken);
    const user = await fillIn(dialog, 'Asha', 'UP16AB1234');

    const warning = await within(dialog).findByText(new RegExp(`${taken.code} was just taken`));
    // The warning takes the intro's fixed slot instead of pushing the fields down.
    const notice = within(dialog).getByTestId('reserve-notice');
    expect(notice).toContainElement(warning);
    expect(within(notice).queryByText(/turns amber/)).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Reserve' })).toBeDisabled();

    const offer = within(dialog).getByRole('button', { name: /^Take L1-/ });
    const alternative = offer.textContent!.replace('Take ', '');
    await user.click(offer);

    expect(
      within(dialog).getByRole('heading', { name: `Reserve ${alternative}` }),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/driver name/i)).toHaveValue('Asha');
    expect(within(dialog).queryByText(/was just taken/)).not.toBeInTheDocument();
    expect(onReserved).not.toHaveBeenCalled();
  });

  it('shows the API’s 409 when the space is taken between the last update and the request', async () => {
    const target = space(1, 'FREE');
    const store = makeStore({
      connection: { mode: 'live', socket: 'connected', nextRetryAt: null },
    });
    await store.dispatch(
      parkpulseApi.util.upsertQueryData('getSpaces', 1, [target, space(2, 'FREE')]),
    );
    // The dialog also asks for the space's booked slots: answer that with none, the POST with 409.
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((request: Request) =>
        Promise.resolve(
          request.method === 'GET'
            ? new Response(
                request.url.includes('/quote')
                  ? JSON.stringify({
                      spaceId: 1,
                      spaceType: 'STANDARD',
                      minutes: 30,
                      paisePerHour: 4000,
                      amountPaise: 2000,
                    })
                  : '[]',
                { headers: { 'Content-Type': 'application/json' } },
              )
            : new Response(
                JSON.stringify({
                  status: 409,
                  title: 'Conflict',
                  detail: 'Someone else just changed this space.',
                }),
                {
                  status: 409,
                  headers: { 'Content-Type': 'application/problem+json' },
                },
              ),
        ),
      ),
    );
    try {
      const { onReserved, dialog } = renderDialog(target, store);
      const user = await fillIn(dialog, 'Asha', 'UP16AB1234');
      await user.click(within(dialog).getByRole('button', { name: 'Reserve' }));

      expect(
        await within(dialog).findByText('Someone else just changed this space.'),
      ).toBeInTheDocument();
      expect(onReserved).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('ReserveDialog booking ahead', () => {
  beforeEach(() => localStorage.clear());

  it('books a later slot even when the space is taken right now', async () => {
    const result = demoBackend.spacesOn(1);
    if (!('data' in result)) throw new Error('no demo spaces');
    const taken = result.data.find((s) => s.status === 'OCCUPIED')!;
    const onReserved = vi.fn();
    render(
      <Provider
        store={makeStore({ connection: { mode: 'demo', socket: 'idle', nextRetryAt: null } })}
      >
        <ReserveDialog space={taken} onClose={vi.fn()} onReserved={onReserved} />
      </Provider>,
    );
    const dialog = screen.getByRole('dialog');
    const user = userEvent.setup();
    await user.type(within(dialog).getByLabelText(/driver name/i), 'Asha');
    await user.type(within(dialog).getByLabelText(/number plate/i), 'UP16AB1234');

    await user.click(within(dialog).getByRole('button', { name: 'Later' }));
    expect(within(dialog).queryByText(/was just taken/)).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText(/starts at/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Book' }));

    await vi.waitFor(() => expect(onReserved).toHaveBeenCalledTimes(1));
    expect(onReserved.mock.calls[0]?.[0]).toMatchObject({ status: 'SCHEDULED', spaceId: taken.id });
  });
});

describe('validateReservation start time', () => {
  const now = Date.parse('2026-12-12T10:00:00Z');
  const base = { driverName: 'Asha', plate: 'UP16AB1234', minutes: 30 };

  it('accepts a slot up to 7 days ahead, not in the past or beyond', () => {
    expect(validateReservation({ ...base, startsAt: '2026-12-13T10:00:00Z' }, now)).toEqual({});
    expect(validateReservation({ ...base, startsAt: '2026-12-12T09:00:00Z' }, now).startsAt).toBe(
      'Pick a time in the future',
    );
    expect(validateReservation({ ...base, startsAt: '2026-12-20T10:00:00Z' }, now).startsAt).toBe(
      'At most 7 days ahead',
    );
    expect(validateReservation({ ...base, startsAt: 'invalid' }, now).startsAt).toBe(
      'Pick a date and time',
    );
  });
});
