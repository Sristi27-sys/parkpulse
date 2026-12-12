-- QR passes. Each reservation has a short random check-in code; the QR on the pass links to the
-- check-in page with it. Knowing the code is what lets a driver check in, like a ticket.

ALTER TABLE reservation ADD COLUMN check_in_code VARCHAR(12);

-- Earlier reservations get a code too (8 upper-case hex characters).
UPDATE reservation SET check_in_code = upper(substr(md5(random()::text || id::text), 1, 8));

ALTER TABLE reservation ALTER COLUMN check_in_code SET NOT NULL;
ALTER TABLE reservation ADD CONSTRAINT uq_reservation_check_in_code UNIQUE (check_in_code);
