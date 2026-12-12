/** Same rules as the API's CreateReservationRequest, so most mistakes never leave the browser. */
export const PLATE_PATTERN = /^[A-Za-z0-9 -]{4,16}$/;
export const MIN_MINUTES = 15;
export const MAX_MINUTES = 120;
/** Same as the API: slots up to 7 days ahead; a start this far in the past means "now". */
export const MAX_AHEAD_MS = 7 * 24 * 60 * 60_000;
export const PAST_TOLERANCE_MS = 2 * 60_000;
/** A scheduled booking starts holding its space this long before its slot. */
export const HOLD_LEAD_MS = 10 * 60_000;

export interface ReservationFields {
  driverName: string;
  plate: string;
  minutes: number;
  /** ISO instant of a later slot; absent for now. */
  startsAt?: string;
}

export type ReservationErrors = Partial<Record<keyof ReservationFields, string>>;

export function validateReservation(
  fields: ReservationFields,
  now: number = Date.now(),
): ReservationErrors {
  const errors: ReservationErrors = {};
  const name = fields.driverName.trim();
  if (!name) errors.driverName = 'Enter the driver’s name';
  else if (name.length > 80) errors.driverName = 'Use at most 80 characters';

  if (!fields.plate.trim()) errors.plate = 'Enter the number plate';
  else if (!PLATE_PATTERN.test(fields.plate))
    errors.plate = '4–16 letters, digits, spaces or hyphens';

  if (
    !Number.isInteger(fields.minutes) ||
    fields.minutes < MIN_MINUTES ||
    fields.minutes > MAX_MINUTES
  ) {
    errors.minutes = `Between ${MIN_MINUTES} and ${MAX_MINUTES} minutes`;
  }

  if (fields.startsAt !== undefined) {
    const at = Date.parse(fields.startsAt);
    if (Number.isNaN(at)) errors.startsAt = 'Pick a date and time';
    else if (at < now - PAST_TOLERANCE_MS) errors.startsAt = 'Pick a time in the future';
    else if (at > now + MAX_AHEAD_MS) errors.startsAt = 'At most 7 days ahead';
  }
  return errors;
}
