-- Seed: one garage, two levels, 60 spaces per level.
--
-- Each level is 1000 x 640 map units with four rows of 15 spaces (A-D):
--
--   y=40   row A  (faces the north lane)
--   y=130  north driving lane (100 units)
--   y=230  row B  } back to back
--   y=320  row C  }
--   y=410  south driving lane (100 units)
--   y=510  row D  (faces the south lane)
--
-- Spaces are 52 x 90 with a 4-unit gap, starting at x=80; the entry ramp is on the west side.
-- A01-A02 are ACCESSIBLE (closest to the entrance) and D13-D15 are EV chargers.
-- About 40% of spaces start OCCUPIED so the map is not empty before the simulator runs.

INSERT INTO garage (id, name, city) VALUES (1, 'Central Plaza', 'Noida');

INSERT INTO level (id, garage_id, name, floor_number, width, height) VALUES
    (1, 1, 'Level 1', 1, 1000, 640),
    (2, 1, 'Level 2', 2, 1000, 640);

INSERT INTO space (level_id, code, x, y, w, h, status, type)
SELECT l.id,
       'L' || l.floor_number || '-' || r.row_code || lpad(n::text, 2, '0'),
       80 + (n - 1) * 56,
       r.y,
       52,
       90,
       CASE WHEN ((n * 7 + r.row_index * 3 + l.floor_number * 5) % 10) < 4 THEN 'OCCUPIED' ELSE 'FREE' END,
       CASE
           WHEN r.row_code = 'A' AND n <= 2 THEN 'ACCESSIBLE'
           WHEN r.row_code = 'D' AND n >= 13 THEN 'EV'
           ELSE 'STANDARD'
       END
FROM level l
CROSS JOIN (VALUES ('A', 0, 40), ('B', 1, 230), ('C', 2, 320), ('D', 3, 510)) AS r (row_code, row_index, y)
CROSS JOIN generate_series(1, 15) AS n
ORDER BY l.id, r.row_index, n;

-- Explicit ids above; move the sequences past them.
SELECT setval('garage_id_seq', (SELECT max(id) FROM garage));
SELECT setval('level_id_seq', (SELECT max(id) FROM level));
