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

![ParkPulse: the live map updates as cars arrive and leave; a driver starts to reserve A08, another car takes it, the dialog offers the nearest free space and B07 turns amber; then Level 2 and the analytics chart](docs/screenshots/demo.gif)

*Recorded against the real Spring Boot API (run locally) during the simulated evening rush. While the form was being filled in, a car
took the chosen space; the dialog said so at once and offered the nearest free one.*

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
- **Always-on demo:** if the API is asleep, the app runs the same logic in the browser and retries
  every 20 seconds.
- **Kafka profile:** the same event flow over Apache Kafka, run locally with docker-compose.

| Live map | Analytics | Mobile, dark mode |
|---|---|---|
| ![Live map](docs/screenshots/live-map.png) | ![Analytics](docs/screenshots/analytics.png) | ![Mobile dark mode](docs/screenshots/mobile-dark.png) |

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
| [Deployment](docs/deployment.md) | Step by step for Neon, Render and GitHub Pages, the repository variables, and troubleshooting |
| [Contributing](CONTRIBUTING.md) | Repository layout, running and testing locally (with or without Docker), conventions |
| [Wiki](https://github.com/Sristi27-sys/parkpulse/wiki) | The same guides for browsing on GitHub |

## Tech stack

| Area | Technology |
|---|---|
| Frontend | React 19, TypeScript (strict), Vite 8, Redux Toolkit + RTK Query, Material UI 9, react-konva, Recharts, React Router (hash routing) |
| Real-time | STOMP over native WebSocket (`@stomp/stompjs`), heartbeats, reconnect with exponential backoff |
| Backend | Java 21, Spring Boot 3.5 (Web, WebSocket, Data JPA, Validation, Actuator), springdoc-openapi |
| Data | PostgreSQL 16, Flyway, optimistic locking with `@Version` |
| Messaging | Spring Kafka behind a `SpaceEventPublisher` interface (profile `kafka`) |
| Testing | JUnit 5, Mockito, Testcontainers, Vitest, Testing Library |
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
| GET | `/garages` | List garages |
| GET | `/garages/{id}/levels` | Levels with map dimensions |
| GET | `/levels/{id}/spaces` | Spaces with position and current status |
| GET | `/garages/{id}/summary` | Free / occupied / reserved per level and in total |
| POST | `/reservations` | Reserve a free space (`spaceId`, `driverName`, `plate`, `minutes` 15–120) |
| GET | `/reservations?plate=` | Reservations for a number plate |
| DELETE | `/reservations/{id}` | Cancel an active reservation |
| GET | `/garages/{id}/analytics/hourly?date=` | Occupancy % per hour for a day |
| GET / PUT | `/simulator` | Read or change the simulator (`enabled`, `eventsPerSecond`) |

STOMP endpoint `/ws` (native WebSocket): `/topic/levels/{levelId}/spaces` and `/topic/garages/{id}/summary`. Connect with `Authorization: Bearer <token>` in the STOMP CONNECT headers to also receive your booking alerts on `/user/queue/notifications` (the inbox is `GET /api/notifications`).

## Testing

```bash
cd backend && ./mvnw verify     # 96 tests: unit + @WebMvcTest, then integration tests on PostgreSQL
cd frontend && npm test          # 54 tests (Vitest + Testing Library)
```

- **Backend unit tests:** reservation rules, simulator weighting and rate, the analytics
  time-weighting maths, and the Kafka publisher's send-after-commit.
- **`@WebMvcTest`:** every controller, with validation (400 with field details), 404 and 409 mapping.
- **Integration (Testcontainers PostgreSQL):**
  - Flyway migrations and seed shape;
  - repositories and optimistic-lock versioning;
  - the reservation lifecycle and expiry job;
  - the **20-thread double-booking test**;
  - a real STOMP client receiving a published event;
  - CORS for REST, health and WebSocket.
  
  Without Docker, set `PARKPULSE_TEST_DB_URL` to an empty PostgreSQL 16 database to run them.
- **Frontend:** cache patching, the connection reducer and health timeout, the demo simulator and
  backend, reserve-dialog validation, a Konva render test with mock data, and the demo-mode
  fallback.

## Deployment

| Part | How |
|---|---|
| Frontend → GitHub Pages | `.github/workflows/frontend.yml` lints, tests and builds on every push, and deploys `frontend/dist` from `main`. Repository variables `VITE_API_URL` and `VITE_WS_URL` point it at the API. |
| API → Render | `render.yaml` blueprint: free Docker web service, health check `/api/actuator/health`, auto-deploy on push to `main`. Secrets are entered in the Render dashboard. |
| Database → Neon | Free PostgreSQL. Flyway creates and seeds it on first start. |

Step-by-step setup and troubleshooting are in **[docs/deployment.md](docs/deployment.md)**.

The JVM is sized for Render's 512 MB (`-XX:MaxRAMPercentage=75 -XX:+UseSerialGC`) and Hikari is
capped at 5 connections for Neon's free tier.

## What I'd do next

- Authentication (OIDC) so reservations belong to signed-in drivers rather than a plate lookup
- Payments and pricing per space type, with EV charging sessions
- Multiple garages with a map-based garage picker
- Ingest real sensor data over MQTT, with Kafka as the backbone
- Occupancy forecasting from the event history
- End-to-end browser tests (Playwright) in CI

## Author

**Sristi Rajput**, Full Stack Software Engineer

[LinkedIn](https://www.linkedin.com/in/sristi-rajput) · [GitHub](https://github.com/Sristi27-sys)

Licensed under the [MIT License](LICENSE).
