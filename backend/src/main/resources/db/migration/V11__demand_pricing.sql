-- Demand pricing: the hourly rate moves with how full the garage is (now, or as forecast for a
-- later slot). Below quiet_below % it is quiet_discount % cheaper; from busy_from % it costs
-- busy_surcharge % more, and from full_from % full_surcharge % more. The price is fixed at booking.

CREATE TABLE demand_pricing (
    garage_id      BIGINT   PRIMARY KEY REFERENCES garage (id),
    enabled        BOOLEAN  NOT NULL,
    quiet_below    SMALLINT NOT NULL,
    quiet_discount SMALLINT NOT NULL CHECK (quiet_discount BETWEEN 0 AND 50),
    busy_from      SMALLINT NOT NULL,
    busy_surcharge SMALLINT NOT NULL CHECK (busy_surcharge BETWEEN 0 AND 100),
    full_from      SMALLINT NOT NULL,
    full_surcharge SMALLINT NOT NULL CHECK (full_surcharge BETWEEN 0 AND 100),
    CHECK (0 < quiet_below AND quiet_below < busy_from AND busy_from < full_from AND full_from <= 100),
    CHECK (full_surcharge >= busy_surcharge)
);

INSERT INTO demand_pricing (garage_id, enabled, quiet_below, quiet_discount, busy_from, busy_surcharge,
                            full_from, full_surcharge)
SELECT id, TRUE, 30, 10, 70, 20, 90, 40 FROM garage;
