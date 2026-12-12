-- Booking ahead. A reservation for a later time slot is SCHEDULED: it does not hold its space yet.
-- Shortly before the slot starts it becomes ACTIVE and the space turns RESERVED; if a car is parked
-- there by then, the booking moves to the nearest free space and remembers where it came from.

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE reservation DROP CONSTRAINT reservation_status_check;
ALTER TABLE reservation ADD CONSTRAINT reservation_status_check
    CHECK (status IN ('SCHEDULED', 'ACTIVE', 'EXPIRED', 'CANCELLED', 'FULFILLED'));

-- The space code the booking was moved away from, when it had to be moved.
ALTER TABLE reservation ADD COLUMN moved_from_code VARCHAR(20);

-- No two live bookings of one space may overlap in time. This is the real guard against double
-- booking a slot; the service checks first only to give a friendlier message.
ALTER TABLE reservation ADD CONSTRAINT ex_reservation_space_slot
    EXCLUDE USING gist (space_id WITH =, tstzrange(starts_at, expires_at) WITH &&)
    WHERE (status IN ('SCHEDULED', 'ACTIVE'));

CREATE INDEX idx_reservation_scheduled_starts ON reservation (starts_at) WHERE status = 'SCHEDULED';
