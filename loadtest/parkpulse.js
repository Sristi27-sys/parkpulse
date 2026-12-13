// k6 load test for the ParkPulse API, spread over one or more API copies that share a database.
//
//   API_URLS=http://localhost:8081,http://localhost:8082 k6 run loadtest/parkpulse.js
//
// Turn the API's rate limit off for the run (APP_RATE_LIMIT_ENABLED=false): every request comes
// from one address. Bookings made here are real rows, so point it at a throwaway database only.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const API_URLS = (__ENV.API_URLS || 'http://localhost:8080').split(',').map((url) => url.trim());
const DURATION = __ENV.DURATION || '60s';

// A booking that loses a race for its space is a correct 409, not a failure.
http.setResponseCallback(http.expectedStatuses({ min: 200, max: 299 }, 409));

const raceWins = new Counter('race_wins');
const raceLosses = new Counter('race_losses');
const bookingsMade = new Counter('bookings_made');

export const options = {
  scenarios: {
    // Drivers looking at the live map: garages, a garage's summary, its levels and spaces.
    browse: {
      executor: 'ramping-vus',
      exec: 'browse',
      startVUs: 0,
      stages: [
        { duration: '15s', target: 30 },
        { duration: DURATION, target: 30 },
        { duration: '10s', target: 0 },
      ],
    },
    // Drivers booking whatever is free, on whichever copy their request lands.
    book: {
      executor: 'constant-vus',
      exec: 'book',
      vus: 8,
      duration: DURATION,
      startTime: '10s',
    },
    // 20 drivers booking the same space at the same moment, half on each copy: exactly one wins.
    race: {
      executor: 'per-vu-iterations',
      exec: 'race',
      vus: 20,
      iterations: 1,
      startTime: '5s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{kind:read}': ['p(95)<500'],
    'http_req_duration{kind:write}': ['p(95)<1000'],
    race_wins: ['count==1'],
    race_losses: ['count==19'],
    checks: ['rate>0.99'],
  },
};

/** Spreads requests over the copies, as a load balancer would. */
function api(n) {
  return API_URLS[n % API_URLS.length];
}

function json(response) {
  try {
    return response.json();
  } catch {
    return null;
  }
}

function randomPlate() {
  const letters = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  const pick = () => letters[Math.floor(Math.random() * letters.length)];
  const digits = String(Math.floor(1000 + Math.random() * 9000));
  return `DL${String(Math.floor(1 + Math.random() * 13)).padStart(2, '0')}${pick()}${pick()}${digits}`;
}

function reserve(base, spaceId) {
  return http.post(
    `${base}/api/reservations`,
    JSON.stringify({ spaceId, driverName: 'Load test', plate: randomPlate(), minutes: 30 }),
    { headers: { 'Content-Type': 'application/json' }, tags: { kind: 'write', name: 'POST /reservations' } },
  );
}

/** Free spaces on every level, read once, plus the race's space (the last free one). */
export function setup() {
  const base = api(0);
  const garages = json(http.get(`${base}/api/garages`)) || [];
  const levels = [];
  const free = [];
  for (const garage of garages) {
    for (const level of json(http.get(`${base}/api/garages/${garage.id}/levels`)) || []) {
      levels.push({ garageId: garage.id, levelId: level.id });
      for (const space of json(http.get(`${base}/api/levels/${level.id}/spaces`)) || []) {
        if (space.status === 'FREE') free.push(space.id);
      }
    }
  }
  if (garages.length === 0 || free.length < 50) {
    throw new Error(`Need seeded garages with free spaces; found ${garages.length} garages, ${free.length} free`);
  }
  return { levels, raceSpace: free.pop(), free };
}

export function browse(data) {
  const base = api(__VU + __ITER);
  const level = data.levels[Math.floor(Math.random() * data.levels.length)];
  check(http.get(`${base}/api/garages`, { tags: { kind: 'read', name: 'GET /garages' } }), {
    'garages 200': (r) => r.status === 200,
  });
  check(http.get(`${base}/api/garages/${level.garageId}/summary`, {
    tags: { kind: 'read', name: 'GET /garages/{id}/summary' },
  }), {
    'summary 200': (r) => r.status === 200,
  });
  check(http.get(`${base}/api/levels/${level.levelId}/spaces`, { tags: { kind: 'read', name: 'GET /levels/{id}/spaces' } }), {
    'spaces 200': (r) => r.status === 200,
  });
  sleep(1 + Math.random());
}

export function book(data) {
  const spaceId = data.free[Math.floor(Math.random() * data.free.length)];
  const base = api(__VU + __ITER);
  const quote = http.get(`${base}/api/reservations/quote?spaceId=${spaceId}&minutes=30`, {
    tags: { kind: 'read', name: 'GET /reservations/quote' },
  });
  check(quote, { 'quote 200': (r) => r.status === 200 });
  const response = reserve(base, spaceId);
  check(response, { 'booking 201 or 409': (r) => r.status === 201 || r.status === 409 });
  if (response.status === 201) bookingsMade.add(1);
  sleep(1 + Math.random() * 2);
}

export function race(data) {
  const response = reserve(api(__VU), data.raceSpace);
  check(response, { 'race 201 or 409': (r) => r.status === 201 || r.status === 409 });
  if (response.status === 201) raceWins.add(1);
  if (response.status === 409) raceLosses.add(1);
}
