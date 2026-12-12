-- Pricing and a simulated checkout. Amounts are whole paise (1 rupee = 100 paise) and include
-- 18% GST, which receipts break out.

CREATE TABLE parking_rate (
    garage_id      BIGINT      NOT NULL REFERENCES garage (id),
    space_type     VARCHAR(16) NOT NULL CHECK (space_type IN ('STANDARD', 'EV', 'ACCESSIBLE')),
    paise_per_hour INTEGER     NOT NULL CHECK (paise_per_hour > 0),
    PRIMARY KEY (garage_id, space_type)
);

-- Central Plaza: Rs 40/h, EV bays Rs 60/h (charging included), accessible bays Rs 20/h.
INSERT INTO parking_rate (garage_id, space_type, paise_per_hour) VALUES
    (1, 'STANDARD', 4000),
    (1, 'EV', 6000),
    (1, 'ACCESSIBLE', 2000);

-- The price is fixed when the booking is made; earlier reservations were free.
ALTER TABLE reservation
    ADD COLUMN amount_paise   INTEGER     NOT NULL DEFAULT 0 CHECK (amount_paise >= 0),
    ADD COLUMN payment_status VARCHAR(16) NOT NULL DEFAULT 'UNPAID'
        CHECK (payment_status IN ('UNPAID', 'PAID', 'REFUNDED')),
    ADD COLUMN payment_method VARCHAR(16) CHECK (payment_method IN ('UPI', 'CARD', 'WALLET')),
    ADD COLUMN paid_at        TIMESTAMPTZ,
    ADD COLUMN receipt_number VARCHAR(24) UNIQUE;
