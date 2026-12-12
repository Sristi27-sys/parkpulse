/** Same rules as the API's CreateReservationRequest, so most mistakes never leave the browser. */
export const PLATE_PATTERN = /^[A-Za-z0-9 -]{4,16}$/;
export const MIN_MINUTES = 15;
export const MAX_MINUTES = 120;

export interface ReservationFields {
  driverName: string;
  plate: string;
  minutes: number;
}

export type ReservationErrors = Partial<Record<keyof ReservationFields, string>>;

export function validateReservation(fields: ReservationFields): ReservationErrors {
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
  return errors;
}
