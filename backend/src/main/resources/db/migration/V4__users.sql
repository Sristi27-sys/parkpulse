-- Accounts. Signing in is optional: guests still reserve with a name and a number plate, and a
-- signed-in user's reservations are also linked to their account.

CREATE TABLE app_user (
    id            BIGSERIAL PRIMARY KEY,
    -- Stored lower-case, so the unique constraint is case-insensitive.
    email         VARCHAR(254) NOT NULL UNIQUE CHECK (email = lower(email)),
    display_name  VARCHAR(80)  NOT NULL,
    password_hash VARCHAR(100) NOT NULL,
    role          VARCHAR(16)  NOT NULL DEFAULT 'USER' CHECK (role IN ('USER', 'ADMIN')),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

ALTER TABLE reservation ADD COLUMN user_id BIGINT REFERENCES app_user (id);

CREATE INDEX idx_reservation_user ON reservation (user_id, starts_at DESC) WHERE user_id IS NOT NULL;
