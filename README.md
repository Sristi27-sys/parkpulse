# ParkPulse

**A real-time smart parking dashboard.** Sensor events stream from a Spring Boot API to every open
browser over WebSockets, spaces change colour the moment a car arrives or leaves, and two people
reserving the same space at the same moment can never both succeed.

[![Backend](https://github.com/Sristi27-sys/parkpulse/actions/workflows/backend.yml/badge.svg)](https://github.com/Sristi27-sys/parkpulse/actions/workflows/backend.yml)
[![Frontend](https://github.com/Sristi27-sys/parkpulse/actions/workflows/frontend.yml/badge.svg)](https://github.com/Sristi27-sys/parkpulse/actions/workflows/frontend.yml)
![Java 21](https://img.shields.io/badge/Java-21-ED8B00?logo=openjdk&logoColor=white)
![Spring Boot 3](https://img.shields.io/badge/Spring%20Boot-3.5-6DB33F?logo=springboot&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

### ▶ [Live demo](https://sristi27-sys.github.io/parkpulse/)

**API:** [Swagger UI](https://parkpulse-api-65o4.onrender.com/api/swagger-ui.html) ·
[health](https://parkpulse-api-65o4.onrender.com/api/actuator/health) · hosted on Render (Singapore)
with PostgreSQL on Neon

> The API runs on a free plan that sleeps when idle and takes **about a minute to wake up**. Until
> it answers, the app runs on demo data in your browser (you'll see a **Demo** badge). It switches to
> live data by itself, with no reload needed.

![ParkPulse demo: the live map updates as cars come and go; a driver hovers a free space, reserves L1-B04 for ₹20, pays with the demo checkout and opens the QR parking pass; then the garage map, Cyber Hub’s EV chargers, the 12-hour forecast, an admin sign-in showing takings by month, and dark mode](docs/screenshots/demo.gif)

*Recorded against the real Spring Boot API, run locally with its own database, and a production build. The checkout is
simulated: no money moves. Played at 1.2× speed.*

## Features

- **Live floor map:** each level drawn to scale with Konva: lanes, entry, EV and accessible
  spaces. Spaces turn green, red or amber within a second of a sensor event. Zoom, pan, and hover
  for the space code, status and how long ago it changed.
- **Reservations with no double booking:** reserve a free space for 15–120 minutes. Concurrent
  attempts are settled by optimistic locking, and the loser gets a clear 409. Holds expire on their
  own, and the reserved car's arrival fulfils the reservation.
- **Live summary:** free / occupied / reserved counts pushed to every browser, throttled to once
  per second.
- **Analytics:** hourly occupancy per level for any day, with the peak hour, replayed from the
  sensor event log.
- **Sensor simulator:** rush-hour weighted (09:00–11:00 and 17:00–20:00 local time). Pause it or
  change its speed from the UI. It goes through the same business rules as real users.
- **Book now or later:** hold a space now, or book a slot up to 7 days ahead. PostgreSQL's
  exclusion constraint stops overlapping slots; the space is held 10 minutes before the start, and
  if a car is parked there the booking moves to the nearest free space of the same kind.
- **Accounts (optional):** sign up to see your bookings in one place and get alerts; guests still
  book with a name and plate. JWT (HS256) sign-in, BCrypt passwords, rate-limited writes, and an
  admin role for the simulator and admin page.
- **Pricing and checkout:** hourly rates per garage and kind of space, GST included, a simulated
  checkout (UPI, card or wallet; no real payment) and a printable GST receipt. Cancelling a paid
  booking refunds it.
- **Demand pricing:** the hourly rate moves with how full the garage is when the booking starts:
  10% off below 30% full, +20% from 70% and +40% from 90% by default, each garage set by the admin.
  "Now" counts parked and held spaces; a later slot uses the occupancy forecast for that hour. The
  booking dialog says why a price moved, and a booking keeps the price it was quoted.
- **Monthly passes:** a signed-in driver buys a pass for one garage, one number plate and this month
  or next (simulated checkout). That car's bookings there in the month cost nothing; the booking
  dialog says so and the receipt shows "paid by monthly pass". The admin sets each garage's pass
  price, and pass sales appear in the month's takings and the CSV.
- **Number-plate scan:** a camera button on every plate field (booking, lookup, passes) reads the
  plate with the phone camera or from a photo, and the Check in page can find a car's booking from
  its plate. Tesseract runs in the browser (nothing is uploaded), loads only on first use, and is
  served from the site itself; the result is fitted to Indian plate layouts, fixing O/0, I/1, B/8
  and similar mix-ups by position, and the driver can correct it before using it.
- **QR passes and check-in:** every booking has a pass with a QR code. Scan it with the phone
  camera on the Check in page (or type its 8-character code) when the car arrives.
- **Route to your space:** each booking (and the check-in screen) shows the way from the entrance
  to the space on the floor map, as an animated path with turn-by-turn directions and the distance.
  The aisles are worked out from the layout itself, so any level gets a route.
- **Alerts:** signed-in drivers hear when their hold starts, ends in 2 minutes, expires or moves,
  pushed over STOMP to their own queue and kept in an inbox. Anyone can watch a taken space and get
  an alert when it frees up. Alerts show as toasts and, if allowed, as browser notifications.
- **Push alerts with the app closed:** turn on Web Push in the alerts menu and booking alerts reach
  the phone or desktop even when no ParkPulse tab is open. The API encrypts each alert for that
  browser (RFC 8291) and signs it with its own VAPID key (RFC 8292), using only the JDK; the key
  pair is created on first start, so there is nothing to configure.
- **Three garages on a map:** Noida, Gurugram and New Delhi on an OpenStreetMap (Leaflet), coloured
  by free spaces, with a garage picker for every page.
- **EV charging:** each EV bay shows its charging session (charge, kWh delivered, time to full),
  simulated from the bay sensor.
- **Occupancy forecast:** the next 12 hours from the last week's pattern, adjusted for how today
  differs, with the likely range.
- **Admin page:** today's bookings, holds and takings per garage, takings for any month day by day
  (every payment is kept) with a CSV download for the accounts, a heatmap of the busiest weekday
  hours over the last 1, 4 or 8 weeks, editable hourly rates and demand pricing, and an activity log
  of who changed rates, pricing or the simulator.
- **Monitoring and tracing:** Prometheus metrics (requests, latency histograms, bookings, takings,
  spaces by status, push outcomes) for an admin or a scraper, and OpenTelemetry traces: every
  response and error carries its trace id, which the app shows after a server error. A compose file
  adds Prometheus, Grafana (with a dashboard) and Jaeger locally. See
  [docs/monitoring.md](docs/monitoring.md).
- **Email receipts (optional):** with an SMTP server configured, signed-in drivers get each
  booking receipt and monthly pass by email, sent after the payment commits so mail trouble
  never touches a payment. Off by default; see [docs/deployment.md](docs/deployment.md).
- **Several API copies, load tested:** one copy at a time runs the booking expiry job and the
  simulator, chosen with a PostgreSQL advisory lock, and another takes over if it stops. A k6 load
  test in CI runs two copies on one database, and 20 drivers racing for one space across them get
  exactly one booking. See [docs/scaling.md](docs/scaling.md).
- **Accessibility and speed checked in CI:** axe-core scans every page and the space dialog in
  light and dark mode for WCAG 2.1 A/AA problems, and Lighthouse holds the build to performance,
  accessibility and Core Web Vitals budgets (LCP under 2.5 s, CLS under 0.1, JavaScript under
  600 KB) before each deploy.
- **Installable (PWA):** a web app manifest and service worker; the app opens offline in demo mode.
- **Always-on demo:** if the API is asleep, the app runs the same logic in the browser and retries
  every 20 seconds.
- **Kafka profile:** the same event flow over Apache Kafka, run locally with docker-compose.

| Live map | Garages |
|---|---|
| ![Live floor map with free, occupied and reserved counts and a garage picker](docs/screenshots/live-map.png) | ![Three garages on an OpenStreetMap map, each with free spaces, rates and a forecast hint](docs/screenshots/garages.png) |
| **Analytics and forecast** | **Mobile, dark mode** |
| ![Yesterday's occupancy by hour per level, and the next 12 hours forecast with a likely range](docs/screenshots/analytics.png) | ![The live map on a phone in dark mode](docs/screenshots/mobile-dark.png) |

## Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser · React SPA (GitHub Pages)"]
        UI["Konva map · MUI pages"]
        Cache["RTK Query cache"]
        Demo["Demo backend<br/>(when the API sleeps)"]
    end
    subgraph API["Spring Boot API (Render, Docker)"]
        Ctl["REST controllers"]
        Svc["Services<br/>optimistic locking"]
        Sim["Simulator + expiry job"]
        Bus{{"SpaceEventPublisher<br/>in-memory | Kafka"}}
        Stomp["STOMP broker /ws"]
    end
    DB[("PostgreSQL<br/>Neon")]

    UI --> Cache
    Cache -- "REST /api" --> Ctl
    Ctl --> Svc
    Sim --> Svc
    Svc -- "JPA + Flyway" --> DB
    Svc -- "after commit" --> Bus
    Bus --> Stomp
    Stomp -- "WebSocket push" --> Cache
    Cache -. "fallback" .-> Demo
```

### Documentation

| Guide | What's in it |
|---|---|
| [Architecture](docs/architecture.md) | Diagrams of the deployment, the API's layers, the real-time event sequence, the double-booking race, demo-mode states and the data model |
| [Monitoring](docs/monitoring.md) | Metrics, traces, the Grafana dashboard and the local Prometheus/Jaeger stack |
| [Scaling](docs/scaling.md) | Running several API copies, which jobs run once, and the k6 load test |
| [Deployment](docs/deployment.md) | Step by step for Neon, Render and GitHub Pages, the repository variables, and troubleshooting |
| [Contributing](CONTRIBUTING.md) | Repository layout, running and testing locally (with or without Docker), conventions |
| [Wiki](https://github.com/Sristi27-sys/parkpulse/wiki) | The same guides for browsing on GitHub |

## Tech stack

| Area | Technology |
|---|---|
| Frontend | React 19, TypeScript (strict), Vite 8, Redux Toolkit + RTK Query, Material UI 9, react-konva, Recharts, Leaflet (react-leaflet), React Router (hash routing) |
| Real-time | STOMP over native WebSocket (`@stomp/stompjs`), heartbeats, reconnect with exponential backoff; Web Push (VAPID, RFC 8291) for alerts with the app closed |
| In the browser | Tesseract.js number-plate scan (self-hosted), QR passes read with the `BarcodeDetector` API, an installable PWA with a service worker |
| Backend | Java 21, Spring Boot 3.5 (Web, WebSocket, Data JPA, Validation, Actuator, Security + OAuth2 resource server for JWT, Mail), springdoc-openapi |
| Data | PostgreSQL 16, Flyway, optimistic locking with `@Version`, an exclusion constraint (`btree_gist`) for bookings ahead, an advisory lock so one API copy runs the scheduled jobs |
| Messaging | Spring Kafka behind a `SpaceEventPublisher` interface (profile `kafka`) |
| Observability | Micrometer with Prometheus metrics, OpenTelemetry traces (OTLP export) |
| Testing | JUnit 5, Mockito, Testcontainers, Vitest, Testing Library, Playwright, axe-core, Lighthouse CI, k6 |
| Delivery | Docker (multi-stage, non-root), GitHub Actions, GitHub Pages, Render, Neon |

## How it works

### Real-time flow
Every status change goes through one class, `SpaceStatusRecorder`. It saves the space, records an
`occupancy_event` when a car arrives or leaves, and publishes a `SpaceEvent`. The event is delivered
**only after the transaction commits**, so browsers never see a change that was rolled back. It goes
to `/topic/levels/{levelId}/spaces` as `{spaceId, code, status, at}`. The browser patches that one
space in the RTK Query cache with `updateQueryData`. Unchanged spaces keep their object identity, so
only the changed Konva shape re-renders.

### Double-booking protection
`space.version` is a JPA `@Version` column. Reserving flips the space from `FREE` to `RESERVED` and
flushes at once. If two requests read the same version, the second `UPDATE … WHERE version = ?`
matches no rows, and the API answers **409 Conflict** as an RFC 9457 ProblemDetail. A partial unique
index (one `ACTIVE` reservation per space) backs this up in the database. `DoubleBookingIT` fires
**20 parallel requests** at one space and asserts that exactly one succeeds.

### Demo mode
On load the app calls `/api/actuator/health` with a 3-second timeout. If there's no answer, RTK
Query's base query routes every request to an in-browser `DemoBackend`. It is seeded from the same
layout as the database and runs the same simulator weighting and reservation rules. It retries the
API every 20 seconds and switches to live data without a page reload.

### Kafka profile
With `SPRING_PROFILES_ACTIVE=kafka`, events go to the `space-events` topic, keyed by space id so
each space stays in order. A `@KafkaListener` relays them to STOMP, and each API instance uses its
own consumer group so it can serve its own WebSocket clients. The free deployment uses the
in-memory bus; docker-compose runs a single-node KRaft broker to show the Kafka path.

## Run locally

**Prerequisites:** Java 21, Node 22.12+ (24 LTS recommended), and Docker for the compose setup and
Testcontainers.

### With docker-compose (PostgreSQL + Kafka + API)

```bash
docker compose up --build          # API on http://localhost:8080 with the kafka profile
cd frontend && npm ci && npm run dev   # http://localhost:5173/parkpulse/
```

### Without Docker for the API

```bash
docker compose up -d postgres      # or any PostgreSQL 16 with a parkpulse database/user
cd backend && ./mvnw spring-boot:run
cd frontend && npm ci && npm run dev
```

Swagger UI: <http://localhost:8080/api/swagger-ui.html> · health: <http://localhost:8080/api/actuator/health>

Configuration comes from environment variables. See [`frontend/.env.example`](frontend/.env.example)
and [`.env.example`](.env.example).

| Variable | Default | Purpose |
|---|---|---|
| `SPRING_DATASOURCE_URL` / `_USERNAME` / `_PASSWORD` | local docker-compose database | Database (Neon needs `?sslmode=require`) |
| `APP_CORS_ALLOWED_ORIGINS` | `http://localhost:5173,https://sristi27-sys.github.io` | Origins for REST, health and the STOMP endpoint |
| `PORT` | `8080` | HTTP port (Render sets it) |
| `VITE_API_URL` / `VITE_WS_URL` | `http://localhost:8080` / derived `ws://…/ws` | Where the frontend finds the API |

## API overview

All endpoints are under `/api` and errors are RFC 9457 ProblemDetail.

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/register`, `/auth/login` | Create an account or sign in; returns a bearer token |
| GET | `/auth/me` | The signed-in user |
| GET | `/garages` | List garages, with address and coordinates |
| GET | `/garages/{id}/rates` | Hourly rates by kind of space (paise, GST included) |
| GET | `/garages/{id}/levels` | Levels with map dimensions |
| GET | `/levels/{id}/spaces` | Spaces with position and current status |
| GET | `/garages/{id}/summary` | Free / occupied / reserved per level and in total |
| POST | `/reservations` | Reserve a space now or for a later slot (`spaceId`, `driverName`, `plate`, `minutes` 15–120, optional `startsAt`) |
| GET | `/reservations?plate=` | Reservations for a number plate |
| GET | `/reservations/mine` | The signed-in user's reservations |
| GET | `/reservations/space/{id}/slots` | A space's booked slots from now on |
| GET | `/reservations/quote?spaceId=&minutes=&startsAt=&plate=` | The price of a booking, with the demand tier (optional `startsAt` prices a later slot; `plate` checks for a monthly pass) |
| POST | `/reservations/{id}/pay` | Simulated checkout (`method`: UPI, CARD or WALLET) |
| GET | `/reservations/{id}/receipt` | GST receipt of a paid booking |
| GET | `/reservations/check-in/{code}` | The booking behind a pass |
| POST | `/reservations/check-in` | Check in with a pass code: the car has arrived |
| DELETE | `/reservations/{id}` | Cancel a booking (refunded if paid) |
| GET | `/garages/{id}/pass-price` | The price of a monthly pass |
| GET | `/passes/mine` | The signed-in user's monthly passes |
| POST | `/passes` | Buy a monthly pass (`garageId`, `plate`, `month` this or next, `method`) |
| GET | `/notifications` | The signed-in user's alerts; `POST /notifications/read` marks them read |
| GET | `/push/public-key` | The VAPID key a browser subscribes to Web Push with |
| POST / DELETE | `/push/subscriptions` | Turn push alerts on (the browser's subscription) or off (`?endpoint=`) for this device |
| GET | `/garages/{id}/analytics/hourly?date=` | Occupancy % per hour for a day |
| GET | `/garages/{id}/analytics/forecast?hours=` | Expected occupancy for the coming 1–24 hours, with a range |
| GET / PUT | `/simulator` | Read or change the simulator (`enabled`, `eventsPerSecond`; changing it needs the admin) |
| GET | `/admin/garages/{id}/stats` | Admin: today's bookings, holds and takings |
| GET | `/admin/garages/{id}/takings?month=YYYY-MM` | Admin: a month's takings, day by day (this month by default) |
| PUT | `/admin/garages/{id}/rates` | Admin: set hourly rates |
| PUT | `/admin/garages/{id}/pass-price` | Admin: set the monthly pass price |
| GET / PUT | `/admin/garages/{id}/demand-pricing` | Admin: demand pricing tiers, and the tier right now |
| GET | `/admin/garages/{id}/takings.csv?month=YYYY-MM` | Admin: a month's paid bookings as CSV (no driver details) |
| GET | `/admin/garages/{id}/busy-hours?weeks=` | Admin: average occupancy by weekday and hour over the last 1–8 weeks |
| GET | `/admin/activity?limit=` | Admin: who changed rates, demand pricing or the simulator, newest first |
| GET | `/actuator/prometheus`, `/actuator/metrics` | Metrics, for an admin token or the `metrics` user (HTTP Basic, `METRICS_PASSWORD`) |

STOMP endpoint `/ws` (native WebSocket): `/topic/levels/{levelId}/spaces` and `/topic/garages/{id}/summary`. Connect with `Authorization: Bearer <token>` in the STOMP CONNECT headers to also receive your booking alerts on `/user/queue/notifications` (the inbox is `GET /api/notifications`).

## Testing

390 automated tests in all. GitHub Actions runs them on every push that changes the backend or frontend:

```bash
cd backend && ./mvnw verify     # 215 tests: 133 unit + @WebMvcTest, then 82 integration tests on PostgreSQL
cd frontend && npm test          # 152 tests (Vitest + Testing Library)
cd frontend && npm run test:e2e  # 23 tests: Playwright + axe in Chromium, against a demo-mode build (first: npx playwright install chromium)
cd frontend && npx @lhci/cli@0.17.0 autorun  # Lighthouse budgets on that build (dist-e2e); see lighthouserc.json
```

- **Backend unit tests:** reservation rules, simulator weighting and rate, the analytics
  time-weighting maths, and the Kafka publisher's send-after-commit.
- **`@WebMvcTest`:** every controller, with validation (400 with field details), 404 and 409 mapping.
- **Integration (Testcontainers PostgreSQL):**
  - Flyway migrations and seed shape;
  - repositories and optimistic-lock versioning;
  - the reservation lifecycle and expiry job;
  - the **20-thread double-booking test**;
  - a real STOMP client receiving a published event, and a signed-in client receiving only its
    own alerts;
  - sign-up, ownership and the admin role; rate limiting;
  - booking ahead, moving a booking whose space is taken, checkout, check-in and the admin API;
  - CORS for REST, health and WebSocket;
  - two copies competing for the scheduled jobs, and one taking over from the other;
  - email receipts to signed-in drivers (with a stand-in mail server), and none for guests.
  
  Without Docker, set `PARKPULSE_TEST_DB_URL` to an empty PostgreSQL 16 database to run them.
- **Frontend:** cache patching, the connection reducer and health timeout, the demo simulator and
  backend, reserve-dialog validation, a Konva render test with mock data, the demo-mode fallback,
  sign-in, checkout, passes, alerts, garages, the admin page, the forecast and EV sessions.
- **Load (k6, `.github/workflows/loadtest.yml`):** two API copies on one database under browsing
  and booking traffic, a 20-driver race for one space across both copies, and failover of the
  scheduled jobs. See [docs/scaling.md](docs/scaling.md).
- **End to end (Playwright, in CI before every deploy):** reserve, pay and check in with the pass;
  switch garage and see its chargers; the forecast; watching a space; the manifest and service
  worker.
- **Accessibility (axe-core, in the Playwright run):** eight pages and the space dialog, in light
  and dark mode, with no WCAG 2.1 A/AA violations. Automated checks find about half of real
  problems, so keyboard and screen-reader use still need testing by a person.
- **Speed (Lighthouse CI, after the Playwright run):** the live map and analytics pages, desktop
  preset, median of 3 runs. Locally they score 0.99 for performance and 1.0 for accessibility,
  with LCP about 0.8–0.9 s; CI fails under 0.85 performance or 0.95 accessibility, or over the
  LCP, CLS, blocking-time or JavaScript budgets.

## Deployment

| Part | How |
|---|---|
| Frontend → GitHub Pages | `.github/workflows/frontend.yml` lints, tests, builds and runs the Playwright, axe and Lighthouse checks on every push, and deploys `frontend/dist` from `main` once both pass. Repository variables `VITE_API_URL` and `VITE_WS_URL` point it at the API. |
| API → Render | `render.yaml` blueprint: free Docker web service, health check `/api/actuator/health`, auto-deploy on push to `main`. Secrets are entered in the Render dashboard. |
| Database → Neon | Free PostgreSQL. Flyway creates and seeds it on first start. |

Step-by-step setup and troubleshooting are in **[docs/deployment.md](docs/deployment.md)**.

The JVM is sized for Render's 512 MB (`-XX:MaxRAMPercentage=75 -XX:+UseSerialGC`) and Hikari is
capped at 5 connections for Neon's free tier.

## What I'd do next

- Ingest real sensor data over MQTT, with Kafka as the backbone
- Real charger telemetry (OCPP) instead of simulated EV sessions
- A real payment gateway (in test mode) behind the checkout
- Sign-in with an identity provider (OIDC) next to email and password

## Author

**Sristi Rajput**, Full Stack Software Engineer

[LinkedIn](https://www.linkedin.com/in/sristi-rajput) · [GitHub](https://github.com/Sristi27-sys)

Licensed under the [MIT License](LICENSE).
