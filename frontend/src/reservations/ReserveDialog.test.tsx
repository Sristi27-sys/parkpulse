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
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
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
