import type { Reservation } from '../api/types';

/**
 * How far ahead a booked slot is still found. The API lets a car in from 10 minutes before; an
 * earlier driver still sees the booking, and the pass page says how long to wait.
 */
const EARLY_MS = 30 * 60_000;

/**
 * The booking a car at the gate is arriving for: a hold that is running, else the next booked slot
 * starting within half an hour.
 */
export function bookingToCheckIn(bookings: Reservation[], now: number): Reservation | undefined {
  const active = bookings.find((r) => r.status === 'ACTIVE' && Date.parse(r.expiresAt) > now);
  if (active) return active;
  return bookings
    .filter((r) => r.status === 'SCHEDULED' && Date.parse(r.startsAt) - now <= EARLY_MS)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
}
