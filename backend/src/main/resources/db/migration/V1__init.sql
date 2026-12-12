-- ParkPulse schema. Map coordinates (x, y, w, h, width, height) are abstract "map units"
-- that the frontend scales to the canvas.

CREATE TABLE garage (
    id   BIGSERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    city VARCHAR(100) NOT NULL
);

CREATE TABLE level (
    id           BIGSERIAL PRIMARY KEY,
    garage_id    BIGINT       NOT NULL REFERENCES garage (id),
    name         VARCHAR(50)  NOT NULL,
    floor_number INTEGER      NOT NULL,
    width        INTEGER      NOT NULL CHECK (width > 0),
    height       INTEGER      NOT NULL CHECK (height > 0),
    CONSTRAINT uq_level_garage_floor UNIQUE (garage_id, floor_number)
);

CREATE TABLE space (
    id                BIGSERIAL PRIMARY KEY,
    level_id          BIGINT      NOT NULL REFERENCES level (id),
    code              VARCHAR(20) NOT NULL UNIQUE,
    x                 INTEGER     NOT NULL,
    y                 INTEGER     NOT NULL,
    w                 INTEGER     NOT NULL CHECK (w > 0),
    h                 INTEGER     NOT NULL CHECK (h > 0),
    status            VARCHAR(16) NOT NULL DEFAULT 'FREE'
        CHECK (status IN ('FREE', 'OCCUPIED', 'RESERVED')),
    type              VARCHAR(16) NOT NULL DEFAULT 'STANDARD'
        CHECK (type IN ('STANDARD', 'EV', 'ACCESSIBLE')),
    status_changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    version           BIGINT      NOT NULL DEFAULT 0
);

CREATE INDEX idx_space_level ON space (level_id);

CREATE TABLE reservation (
    id          BIGSERIAL PRIMARY KEY,
    space_id    BIGINT      NOT NULL REFERENCES space (id),
    driver_name VARCHAR(80) NOT NULL,
    plate       VARCHAR(16) NOT NULL,
    starts_at   TIMESTAMPTZ NOT NULL,
    expires_at  TIMESTAMPTZ NOT NULL,
    status      VARCHAR(16) NOT NULL
        CHECK (status IN ('ACTIVE', 'EXPIRED', 'CANCELLED', 'FULFILLED')),
    CONSTRAINT ck_reservation_window CHECK (expires_at > starts_at)
);

CREATE INDEX idx_reservation_plate ON reservation (plate);
CREATE INDEX idx_reservation_status_expires ON reservation (status, expires_at);
-- Second line of defence behind optimistic locking: one ACTIVE reservation per space.
CREATE UNIQUE INDEX uq_reservation_active_space ON reservation (space_id) WHERE status = 'ACTIVE';

CREATE TABLE occupancy_event (
    id          BIGSERIAL PRIMARY KEY,
    space_id    BIGINT      NOT NULL REFERENCES space (id),
    type        VARCHAR(8)  NOT NULL CHECK (type IN ('ARRIVED', 'LEFT')),
    occurred_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_occupancy_event_occurred_at ON occupancy_event (occurred_at);
