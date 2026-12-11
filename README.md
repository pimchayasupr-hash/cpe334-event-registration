# CPE 334 Event Registration and Attendance System

- **Course:** CPE 334 Introduction to Software Engineering in the Age of AI Agents (Semester 1/2026)
- **Theme:** Theme 3 — Event Registration and Attendance System (Faculty and University Academic Workshops & Seminars)
- **Team:** ยอดนักบิด (Section 131)
  - Pimchaya Suprateravarnit (`67070505223`, `@pimchayasupr-hash`)
  - Suphattra Kongsiriphat (`67070505228`, `@supa-gif173`)
- **Live Cloud Run URL:** https://sdb3eb069-4d7hbszvwq-as.a.run.app

---

## 1. Implemented Feature Scope (Sprints 1–3 + Lab 7 CR)

| Sprint | Feature ID | Capability |
|---|---|---|
| **Sprint 1** | `F-01` | Stateful DB-backed authentication (`POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `httpOnly` cookie, 8-hour TTL, `bcryptjs` cost 10) |
| **Sprint 1** | `F-02` | `DRAFT` event creation, separate `PUBLISHED` transition (`startAt > now`), capacity management (`1..500`, `capacity >= activeCount`), event discovery (`GET /api/events`) |
| **Sprint 1 + Lab 7** | `F-03` | Participant registration with pessimistic row-level locking (`User -> Event` lock hierarchy), last-seat concurrency safety (`NFR-03`), duplicate prevention, and `BR-05 v2.0` half-open `[startAt, endAt)` schedule-overlap prevention (`409 SCHEDULE_CONFLICT`) + `GET /api/events` `scheduleConflict` indicator |
| **Sprint 1** | `F-04` | Owner-only organizer registrant roster (`GET /api/events/:id/registrations`), privacy isolation, and operational probes (`GET /api/health`, `GET /api/ready`) |
| **Sprint 2** | `F-05` | Participant registration cancellation (`POST /api/registrations/:id/cancel`), seat release, and `AD-05` partial unique index allowing re-registration |
| **Sprint 2** | `F-06` | Optional `registrationDeadline` enforcement (`<= startAt`) on both registration and cancellation |
| **Sprint 2** | `F-07` | Organizer event editing (`PATCH /api/events/:id`), manual registration closing (`POST /api/events/:id/close`), and catalog search/filtering (`category`, `q`, `availableOnly`) |
| **Sprint 3** | `F-08` | Organizer on-site check-in & attendance recording (`PATCH /api/events/:id/registrations/:regId/attendance`, `PRESENT` / `ABSENT` / `UNMARKED`) |
| **Sprint 3** | `F-09` | Event attendance summary & participation rate report (`GET /api/events/:id/summary`, `attendanceRate = presentCount / activeRegistrationsCount * 100`) |

---

## 2. Technology Stack & Architecture

- **Frontend:** React 18, TypeScript, Vite (`client/`)
- **Backend:** Node.js 24 LTS, Express 4, TypeScript (`server/`)
- **Database & ORM:** PostgreSQL 16 + Prisma ORM v5 (`server/prisma/`)
- **Containerization & CI/CD:** Multi-stage `Dockerfile`, `docker-compose.yml`, GitHub Actions (`.github/workflows/ci-docker.yml`, `deploy.yml`), GCP Cloud Run + Cloud SQL + Secret Manager + Workload Identity Federation (WIF)

---

## 3. Environment Variables

Copy `.env.example` to `.env` (gitignored; **never commit real passwords or connection strings**):

| Variable | Description | Example / Placeholder |
|---|---|---|
| `PORT` | HTTP server listening port | `3000` |
| `NODE_ENV` | Runtime mode (`development` / `production`) | `development` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://eventreg:eventreg@localhost:5432/eventreg?schema=public` |
| `POSTGRES_USER` | Local Docker Compose PostgreSQL user | `eventreg` |
| `POSTGRES_PASSWORD` | Local Docker Compose PostgreSQL password | `eventreg` |
| `POSTGRES_DB` | Local Docker Compose PostgreSQL database name | `eventreg` |
| `SEED_ORGANIZER_EMAIL` | Seeded organizer account email | `organizer@kmutt.ac.th` |
| `SEED_ORGANIZER_PASSWORD` | Seeded organizer password (env-only) | `change-me-organizer` |
| `SEED_PARTICIPANT_EMAIL` | Seeded participant account email | `participant@kmutt.ac.th` |
| `SEED_PARTICIPANT_PASSWORD` | Seeded participant password (env-only) | `change-me-participant` |

---

## 4. Local Setup, Migrations, Build & Test Commands

### 4.1 Docker Compose (Full Stack)
```bash
cp .env.example .env
# Edit .env with local synthetic passwords
docker compose up --build
```
This starts PostgreSQL 16 (`db`), runs `npx prisma migrate deploy && npm run prisma:seed` (`migrate`), and starts the unified Express + React server on `http://localhost:3000`.

### 4.2 Manual Local Development & Verification
```bash
# 1. Start PostgreSQL (via Docker or local PostgreSQL 16+)
docker compose up -d db

# 2. Backend: install, generate Prisma client, migrate, seed, test, build
cd server
npm ci
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm test
npm run build

# 3. Frontend: install, test, build
cd ../client
npm ci
npm test
npm run build
```

### 4.3 Prisma Migrations
All schema changes are additive and tracked under `server/prisma/migrations/`:
1. `20261111000000_init` — Initial Sprint 1 schema (`User`, `Session`, `Event`, `Registration`)
2. `20261129000000_f05_f06_deadline_cancel` — `registrationDeadline`, `CANCELLED` status, `cancelledAt`, `AD-05` partial unique index
3. `20261129010000_f07_event_closed` — `EventStatus.CLOSED`
4. `20261130000000_f08_attendance_checkin` — `AttendanceStatus` enum (`UNMARKED`, `PRESENT`, `ABSENT`), `checkedInAt`, `checkedInBy`

---

## 5. REST API Summary

| Endpoint | Method | Role | Purpose |
|---|---|---|---|
| `/api/health` | `GET` | Public | Liveness probe (`200 OK`) |
| `/api/ready` | `GET` | Public | Readiness & PostgreSQL connectivity (`200` / `503`) |
| `/api/auth/login` | `POST` | Public | Authenticate user & set `httpOnly` `sid` cookie |
| `/api/auth/me` | `GET` | Authenticated | Return current authenticated user |
| `/api/auth/logout` | `POST` | Authenticated | Delete DB session & clear `sid` cookie |
| `/api/events` | `GET` | Authenticated | List `PUBLISHED`/`CLOSED` events with `scheduleConflict` & filters (`category`, `q`, `availableOnly`) |
| `/api/events/:id` | `GET` | Authenticated | Get event details (`DRAFT` visible to owning organizer only) |
| `/api/organizer/events` | `GET` | `ORGANIZER` | List all events owned by current organizer |
| `/api/events` | `POST` | `ORGANIZER` | Create event in `DRAFT` status |
| `/api/events/:id` | `PATCH` | `ORGANIZER` (Owner) | Edit `DRAFT` or `PUBLISHED` event metadata |
| `/api/events/:id/publish` | `POST` | `ORGANIZER` (Owner) | Publish `DRAFT` event (`startAt > now`) |
| `/api/events/:id/capacity` | `PATCH` | `ORGANIZER` (Owner) | Update capacity (`1..500`, `>= activeCount`) |
| `/api/events/:id/close` | `POST` | `ORGANIZER` (Owner) | Close `PUBLISHED` event registration (`CLOSED`) |
| `/api/events/:id/registrations` | `GET` | `ORGANIZER` (Owner) | View `ACTIVE` registrant roster + attendance status |
| `/api/events/:id/registrations` | `POST` | `PARTICIPANT` | Register for event (`User -> Event` lock, capacity, `BR-05 v2.0` overlap check) |
| `/api/registrations/me` | `GET` | `PARTICIPANT` | View own persisted registrations |
| `/api/registrations/:id/cancel` | `POST` | `PARTICIPANT` (Owner) | Cancel `ACTIVE` registration before deadline/start |
| `/api/events/:id/registrations/:regId/attendance` | `PATCH` | `ORGANIZER` (Owner) | Record/update attendance (`PRESENT` / `ABSENT`) |
| `/api/events/:id/summary` | `GET` | `ORGANIZER` (Owner) | Event attendance summary & participation rate |

---

## 6. CI/CD & Cloud Run Deployment

- **Pull Request CI (`.github/workflows/ci-docker.yml`):** Runs deploy-script syntax/offline unit tests, backend Vitest suite against ephemeral PostgreSQL 16, frontend Vitest + Vite build, and production Docker image build verification.
- **Production Release (`.github/workflows/deploy.yml`):** Triggered on merge to `main`. Reuses `test-and-docker`, builds and pushes image to Artifact Registry, runs `deploy/release.sh` (`sdb3eb069-migrate` Cloud Run Job + Cloud Run service deploy), and verifies live endpoints with `deploy/smoke_test.py`.

---

## 7. Engineering Documentation

- [SRS](docs/srs.md) | [System SDS](docs/system-sds.md) | [Feature Inventory](docs/features.md) | [Traceability Matrix](docs/traceability.md)
- **Sprint 1 Contracts:** [F-01](docs/sprints/sprint-1/f-01-auth-session.md), [F-02](docs/sprints/sprint-1/f-02-event-management.md), [F-03](docs/sprints/sprint-1/f-03-registration-concurrency.md), [F-04](docs/sprints/sprint-1/f-04-organizer-roster.md)
- **Sprint 2 Contracts:** [F-05](docs/sprints/sprint-2/f-05-registration-cancellation.md), [F-06](docs/sprints/sprint-2/f-06-registration-deadline.md), [F-07](docs/sprints/sprint-2/f-07-event-edit-close-filter.md)
- **Sprint 3 Contracts:** [F-08](docs/sprints/sprint-3/f-08-attendance-checkin.md), [F-09](docs/sprints/sprint-3/f-09-attendance-summary.md)
- **Labs & Operations:** [Deployment Guide](docs/labs/lab05/deployment.md) | [Lab 7 Impact Analysis](docs/labs/lab07/impact-analysis.md)
- **Final Delivery PDF Bundler:** `npm run check:final` (checks remaining placeholders in `docs/final-delivery/results.yaml`) and `npm run build:final` (generates the self-contained Final Delivery PDF via `scripts/bundle_final.js`)
