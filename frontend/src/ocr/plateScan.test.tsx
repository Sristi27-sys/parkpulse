import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Reservation } from '../api/types';
import { bookingToCheckIn } from './bookingToCheckIn';
import { PlateScanButton } from './PlateScanButton';

vi.mock('./plateOcr', () => ({
  prepare: vi.fn(() => document.createElement('canvas')),
  readPlate: vi.fn(),
}));
const { readPlate } = await import('./plateOcr');

/** jsdom never loads images: fire onload as soon as a src is set. */
class LoadingImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = 900;
  naturalHeight = 200;
  set src(_: string) {
    setTimeout(() => this.onload?.(), 0);
  }
}

beforeEach(() => {
  vi.stubGlobal('Image', LoadingImage);
  URL.createObjectURL = vi.fn(() => 'blob:photo');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

async function scanPhoto() {
  await userEvent.click(screen.getByRole('button', { name: 'Scan plate' }));
  const dialog = await screen.findByRole('dialog');
  // jsdom has no camera: only the photo route is offered.
  expect(within(dialog).queryByRole('button', { name: 'Read plate' })).toBeNull();
  const input = dialog.querySelector('input[type="file"]') as HTMLInputElement;
  await userEvent.upload(input, new File(['x'], 'plate.jpg', { type: 'image/jpeg' }));
  return dialog;
}

describe('PlateScanButton', () => {
  it('fills the field with the plate read from a photo', async () => {
    vi.mocked(readPlate).mockResolvedValue({
      plate: 'DL3CAB1234',
      text: 'IND DL3CAB1234',
      confidence: 88,
    });
    const onPlate = vi.fn();
    render(<PlateScanButton onPlate={onPlate} />);

    const dialog = await scanPhoto();
    expect(await within(dialog).findByLabelText('Plate read')).toHaveValue('DL3CAB1234');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Use this plate' }));
    expect(onPlate).toHaveBeenCalledWith('DL3CAB1234');
  });

  it('lets the driver correct a reading that is not a plate', async () => {
    vi.mocked(readPlate).mockResolvedValue({ plate: null, text: 'PARK', confidence: 40 });
    const onPlate = vi.fn();
    render(<PlateScanButton onPlate={onPlate} />);

    const dialog = await scanPhoto();
    expect(await within(dialog).findByText(/No plate found/)).toBeInTheDocument();
    const field = within(dialog).getByLabelText('Plate read');
    await userEvent.clear(field);
    await userEvent.type(field, 'up16 ab 1234');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Use this plate' }));
    expect(onPlate).toHaveBeenCalledWith('UP16 AB 1234');
  });
});

describe('bookingToCheckIn', () => {
  const now = Date.parse('2026-12-12T04:00:00Z');
  const booking = (id: number, status: Reservation['status'], startMin: number): Reservation =>
    ({
      id,
      status,
      startsAt: new Date(now + startMin * 60_000).toISOString(),
      expiresAt: new Date(now + (startMin + 60) * 60_000).toISOString(),
      checkInCode: `CODE${id}`,
    }) as Reservation;

  it('prefers a running hold, then the next slot within half an hour', () => {
    expect(bookingToCheckIn([booking(1, 'SCHEDULED', 20), booking(2, 'ACTIVE', -5)], now)?.id).toBe(
      2,
    );
    expect(
      bookingToCheckIn([booking(3, 'SCHEDULED', 25), booking(4, 'SCHEDULED', 10)], now)?.id,
    ).toBe(4);
    expect(
      bookingToCheckIn([booking(5, 'SCHEDULED', 90), booking(6, 'FULFILLED', -30)], now),
    ).toBeUndefined();
  });
});
