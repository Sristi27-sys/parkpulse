-- Analytics replays occupancy_event per space ("is the latest event before T an ARRIVED?").
CREATE INDEX idx_occupancy_event_space_time ON occupancy_event (space_id, occurred_at);

-- 1. A week of history (the 7 days before this migration ran, Asia/Kolkata time) so the analytics
--    page has data on a fresh deployment. Each space gets one pattern per day:
--      40% office worker   arrives 08:00-10:29, stays 8.5-10.5 h  (leaves 16:30-20:58)
--      15% shopper         11:00-12:59 for 1-3 h, then again 17:30-19:29 for 1.5-3 h
--      40% evening visitor arrives 17:00-19:29, stays 1.5-3.5 h
--       5% unused that day
--    That gives a morning build-up, a midday plateau and the busiest stretch 17:00-20:00, like the
--    simulator. Visits never overlap and end before midnight, so ARRIVED / LEFT alternate per space.
--    hashtext() makes it deterministic: every deployment gets the same history shape.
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
    FROM space s CROSS JOIN days d
),
visits AS (
    -- office worker
    SELECT space_id, day + time '08:00' + make_interval(mins => (r1 % 150)::int) AS arrive_local,
           510 + r2 % 120 AS stay_minutes
    FROM space_days WHERE pattern < 40
    UNION ALL
    -- shopper, midday visit
    SELECT space_id, day + time '11:00' + make_interval(mins => (r1 % 120)::int), 60 + r2 % 120
    FROM space_days WHERE pattern >= 40 AND pattern < 55
    UNION ALL
    -- shopper, evening visit
    SELECT space_id, day + time '17:30' + make_interval(mins => (r3 % 120)::int), 90 + r4 % 90
    FROM space_days WHERE pattern >= 40 AND pattern < 55
    UNION ALL
    -- evening visitor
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

-- 2. Cars parked by the seed (V2) arrived when the seed ran; record that so replaying events
--    reproduces today's statuses.
INSERT INTO occupancy_event (space_id, type, occurred_at)
SELECT id, 'ARRIVED', status_changed_at
FROM space
WHERE status = 'OCCUPIED';
