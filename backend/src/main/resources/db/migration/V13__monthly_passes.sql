-- Monthly passes: a signed-in driver buys a pass for one garage, one number plate and one calendar
-- month (garage time). That car's bookings there in that month cost nothing and are marked paid
-- by PASS. Each garage has a pass price, at first 50 hours of its standard rate.

CREATE TABLE pass_price (
    garage_id   BIGINT  PRIMARY KEY REFERENCES garage (id),
    price_paise INTEGER NOT NULL CHECK (price_paise BETWEEN 100 AND 10000000)
);

INSERT INTO pass_price (garage_id, price_paise)
SELECT garage_id, paise_per_hour * 50 FROM parking_rate WHERE space_type = 'STANDARD';

CREATE TABLE monthly_pass (
    id             BIGSERIAL   PRIMARY KEY,
    pass_number    VARCHAR(24) NOT NULL UNIQUE,
    garage_id      BIGINT      NOT NULL REFERENCES garage (id),
    user_id        BIGINT      NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    plate          VARCHAR(16) NOT NULL,
    month          DATE        NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),
    price_paise    INTEGER     NOT NULL CHECK (price_paise > 0),
    payment_method VARCHAR(16) NOT NULL CHECK (payment_method IN ('UPI', 'CARD', 'WALLET')),
    paid_at        TIMESTAMPTZ NOT NULL,
    UNIQUE (garage_id, plate, month)
);

CREATE INDEX idx_monthly_pass_user ON monthly_pass (user_id, month DESC);

ALTER TABLE reservation DROP CONSTRAINT reservation_payment_method_check;
ALTER TABLE reservation ADD CONSTRAINT reservation_payment_method_check
    CHECK (payment_method IN ('UPI', 'CARD', 'WALLET', 'PASS'));

ALTER TABLE admin_activity DROP CONSTRAINT admin_activity_action_check;
ALTER TABLE admin_activity ADD CONSTRAINT admin_activity_action_check
    CHECK (action IN ('RATES', 'DEMAND_PRICING', 'SIMULATOR', 'PASS_PRICE'));
