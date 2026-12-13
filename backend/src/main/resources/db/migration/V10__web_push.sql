-- Web Push: booking alerts reach a signed-in user's phone or desktop even when ParkPulse is closed.

-- The server's VAPID key pair (P-256), created on first start. One row only.
CREATE TABLE push_vapid_key (
    id          SMALLINT     PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    public_key  VARCHAR(100) NOT NULL, -- uncompressed point, base64url
    private_key VARCHAR(100) NOT NULL, -- the 32-byte scalar, base64url
    created_at  TIMESTAMPTZ  NOT NULL
);

-- One row per browser that turned push alerts on. The endpoint is the push service URL the browser
-- gave us; p256dh and auth are its keys for encrypting the message (RFC 8291).
CREATE TABLE push_subscription (
    id         BIGSERIAL    PRIMARY KEY,
    user_id    BIGINT       NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    endpoint   VARCHAR(1000) NOT NULL UNIQUE,
    p256dh     VARCHAR(100) NOT NULL,
    auth       VARCHAR(40)  NOT NULL,
    created_at TIMESTAMPTZ  NOT NULL
);

CREATE INDEX idx_push_subscription_user ON push_subscription (user_id, created_at);
