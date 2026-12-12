-- Two more garages, and where each garage is (for the map of garages).
--
-- Same 1000 x 640 floor plan as V2. Space codes are unique across garages, so each garage has
-- its own letter: L (Central Plaza), C (Cyber Hub), P (Connaught Place): "C1-A01" is Cyber Hub,
-- level 1, row A, space 1.

ALTER TABLE garage
    ADD COLUMN latitude  DOUBLE PRECISION,
    ADD COLUMN longitude DOUBLE PRECISION,
    ADD COLUMN address   VARCHAR(200);

UPDATE garage SET latitude = 28.5708, longitude = 77.3261, address = 'Sector 18, Noida' WHERE id = 1;

INSERT INTO garage (id, name, city, latitude, longitude, address) VALUES
    (2, 'Cyber Hub', 'Gurugram', 28.4951, 77.0890, 'DLF Cyber City, Gurugram'),
    (3, 'Connaught Place', 'New Delhi', 28.6315, 77.2167, 'Inner Circle, Connaught Place');

ALTER TABLE garage
    ALTER COLUMN latitude SET NOT NULL,
    ALTER COLUMN longitude SET NOT NULL,
    ALTER COLUMN address SET NOT NULL;

INSERT INTO level (id, garage_id, name, floor_number, width, height) VALUES
    (3, 2, 'Level 1', 1, 1000, 640),
    (4, 3, 'Level 1', 1, 1000, 640),
    (5, 3, 'Level 2', 2, 1000, 640);

-- Cyber Hub has more chargers (D11-D15); Connaught Place matches Central Plaza.
INSERT INTO space (level_id, code, x, y, w, h, status, type)
SELECT l.id,
       g.letter || l.floor_number || '-' || r.row_code || lpad(n::text, 2, '0'),
       80 + (n - 1) * 56,
       r.y,
       52,
       90,
       CASE WHEN ((n * 7 + r.row_index * 3 + l.floor_number * 5 + l.garage_id * 2) % 10) < 4
            THEN 'OCCUPIED' ELSE 'FREE' END,
       CASE
           WHEN r.row_code = 'A' AND n <= 2 THEN 'ACCESSIBLE'
           WHEN r.row_code = 'D' AND n >= g.first_ev THEN 'EV'
           ELSE 'STANDARD'
       END
FROM level l
JOIN (VALUES (2, 'C', 11), (3, 'P', 13)) AS g (garage_id, letter, first_ev) ON g.garage_id = l.garage_id
CROSS JOIN (VALUES ('A', 0, 40), ('B', 1, 230), ('C', 2, 320), ('D', 3, 510)) AS r (row_code, row_index, y)
CROSS JOIN generate_series(1, 15) AS n
ORDER BY l.id, r.row_index, n;

SELECT setval('garage_id_seq', (SELECT max(id) FROM garage));
SELECT setval('level_id_seq', (SELECT max(id) FROM level));

-- Rs/h, GST included: Cyber Hub is the priciest, Connaught Place in between.
INSERT INTO parking_rate (garage_id, space_type, paise_per_hour) VALUES
    (2, 'STANDARD', 6000),
    (2, 'EV', 8000),
    (2, 'ACCESSIBLE', 3000),
    (3, 'STANDARD', 5000),
    (3, 'EV', 7000),
    (3, 'ACCESSIBLE', 2500);

-- A week of history for the new spaces, generated exactly as V3 did for the first garage.
WITH days AS (
    SELECT d::date AS day
    FROM generate_series((now() AT TIME ZONE 'Asia/Kolkata')::date - 7,
                         (now() AT TIME ZONE 'Asia/Kolkata')::date - 1,
                         interval '1 day') AS d
),
space_days AS (
    SELECT s.id AS space_id,
           d.day,
           abs(hashtext(s.id || ':' || d.day || ':pattern')::bigint) % 100 AS pattern,
           abs(hashtext(s.id || ':' || d.day || ':a')::bigint)              AS r1,
           abs(hashtext(s.id || ':' || d.day || ':b')::bigint)              AS r2,
           abs(hashtext(s.id || ':' || d.day || ':c')::bigint)              AS r3,
           abs(hashtext(s.id || ':' || d.day || ':d')::bigint)              AS r4
    FROM space s
    JOIN level l ON l.id = s.level_id
    CROSS JOIN days d
    WHERE l.garage_id IN (2, 3)
),
visits AS (
    SELECT space_id, day + time '08:00' + make_interval(mins => (r1 % 150)::int) AS arrive_local,
           510 + r2 % 120 AS stay_minutes
    FROM space_days WHERE pattern < 40
    UNION ALL
    SELECT space_id, day + time '11:00' + make_interval(mins => (r1 % 120)::int), 60 + r2 % 120
    FROM space_days WHERE pattern >= 40 AND pattern < 55
    UNION ALL
    SELECT space_id, day + time '17:30' + make_interval(mins => (r3 % 120)::int), 90 + r4 % 90
    FROM space_days WHERE pattern >= 40 AND pattern < 55
    UNION ALL
    SELECT space_id, day + time '17:00' + make_interval(mins => (r1 % 150)::int), 90 + r2 % 120
    FROM space_days WHERE pattern >= 55 AND pattern < 95
)
INSERT INTO occupancy_event (space_id, type, occurred_at)
SELECT v.space_id, e.type, e.occurred_at
FROM visits v
CROSS JOIN LATERAL (
    VALUES ('ARRIVED', v.arrive_local AT TIME ZONE 'Asia/Kolkata'),
           ('LEFT', (v.arrive_local + make_interval(mins => v.stay_minutes::int)) AT TIME ZONE 'Asia/Kolkata')
) AS e (type, occurred_at)
ORDER BY e.occurred_at;

-- Cars the seed parked in the new garages arrived now.
INSERT INTO occupancy_event (space_id, type, occurred_at)
SELECT s.id, 'ARRIVED', s.status_changed_at
FROM space s JOIN level l ON l.id = s.level_id
WHERE l.garage_id IN (2, 3) AND s.status = 'OCCUPIED';
