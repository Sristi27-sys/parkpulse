-- The simulator's admin settings, shared by every API copy so a pause on one copy pauses them all.
-- No row means "use the app.simulator.* defaults"; the first admin change writes it.
CREATE TABLE simulator_settings (
    id                SMALLINT PRIMARY KEY CHECK (id = 1),
    enabled           BOOLEAN          NOT NULL,
    events_per_second DOUBLE PRECISION NOT NULL CHECK (events_per_second BETWEEN 0.2 AND 20),
    updated_at        TIMESTAMPTZ      NOT NULL
);
