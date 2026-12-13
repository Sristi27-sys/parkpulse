-- What admins changed and when: rates, demand pricing and the simulator. The name is copied so an
-- entry still reads right if the account is later deleted.

CREATE TABLE admin_activity (
    id         BIGSERIAL    PRIMARY KEY,
    at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    user_id    BIGINT       REFERENCES app_user (id) ON DELETE SET NULL,
    actor      VARCHAR(80)  NOT NULL,
    garage_id  BIGINT       REFERENCES garage (id),
    action     VARCHAR(24)  NOT NULL CHECK (action IN ('RATES', 'DEMAND_PRICING', 'SIMULATOR')),
    summary    VARCHAR(400) NOT NULL
);

CREATE INDEX idx_admin_activity_at ON admin_activity (at DESC);
