-- In-app notifications for signed-in users (a hold started, ends soon, expired or moved).
-- Pushed live over STOMP to /user/queue/notifications and kept here as an inbox for a week.

CREATE TABLE notification (
    id             BIGSERIAL PRIMARY KEY,
    user_id        BIGINT       NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    kind           VARCHAR(16)  NOT NULL CHECK (kind IN ('HELD', 'EXPIRING', 'EXPIRED', 'MOVED')),
    title          VARCHAR(120) NOT NULL,
    body           VARCHAR(400) NOT NULL,
    reservation_id BIGINT       REFERENCES reservation (id) ON DELETE SET NULL,
    created_at     TIMESTAMPTZ  NOT NULL,
    read_at        TIMESTAMPTZ
);

CREATE INDEX idx_notification_user ON notification (user_id, created_at DESC);

-- Set once the "your hold ends soon" warning has gone out, so it is sent only once.
ALTER TABLE reservation ADD COLUMN expiry_warned_at TIMESTAMPTZ;
