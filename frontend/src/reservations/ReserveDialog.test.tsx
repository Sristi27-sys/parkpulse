import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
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
  function renderDialog(spaceId: number) {
    const store = makeStore({ connection: { mode: 'demo', socket: 'idle', nextRetryAt: null } });
    const onReserved = vi.fn();
    const onClose = vi.fn();
    const target = space(spaceId, 'FREE', { code: 'L1-A01' });
    render(
      <Provider store={store}>
        <ReserveDialog space={target} onClose={onClose} onReserved={onReserved} />
      </Provider>,
    );
    return { onReserved, onClose, dialog: screen.getByRole('dialog') };
  }

  it('shows field errors and does not submit an empty form', async () => {
    const user = userEvent.setup();
    const { onReserved, dialog } = renderDialog(1);

    await user.clear(within(dialog).getByLabelText(/number plate/i));
    await user.click(within(dialog).getByRole('button', { name: 'Reserve' }));

    expect(within(dialog).getByText('Enter the driver’s name')).toBeInTheDocument();
    expect(within(dialog).getByText('Enter the number plate')).toBeInTheDocument();
    expect(onReserved).not.toHaveBeenCalled();
  });

  it('reserves the space and reports the reservation', async () => {
    const user = userEvent.setup();
    const freeId = demoBackend.spacesOn(1);
    const id = 'data' in freeId ? freeId.data.find((s) => s.status === 'FREE')!.id : 1;
    const { onReserved, dialog } = renderDialog(id);

    await user.type(within(dialog).getByLabelText(/driver name/i), 'Asha');
    await user.clear(within(dialog).getByLabelText(/number plate/i));
    await user.type(within(dialog).getByLabelText(/number plate/i), 'up16 ab 1234');
    await user.click(within(dialog).getByRole('button', { name: 'Reserve' }));

    await vi.waitFor(() => expect(onReserved).toHaveBeenCalledTimes(1));
    expect(onReserved.mock.calls[0]?.[0]).toMatchObject({
      spaceId: id,
      plate: 'UP16AB1234',
      status: 'ACTIVE',
    });
  });

  it('explains a conflict when the space was just taken', async () => {
    const user = userEvent.setup();
    const result = demoBackend.spacesOn(1);
    const taken = 'data' in result ? result.data.find((s) => s.status === 'OCCUPIED')!.id : 1;
    const { onReserved, dialog } = renderDialog(taken);

    await user.type(within(dialog).getByLabelText(/driver name/i), 'Asha');
    await user.clear(within(dialog).getByLabelText(/number plate/i));
    await user.type(within(dialog).getByLabelText(/number plate/i), 'UP16AB1234');
    await user.click(within(dialog).getByRole('button', { name: 'Reserve' }));

    expect(await within(dialog).findByText(/Pick another free space/)).toBeInTheDocument();
    expect(onReserved).not.toHaveBeenCalled();
  });
});
