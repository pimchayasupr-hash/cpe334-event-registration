# CPE334 Lab 7 — Part B: Implementation GREEN & Regression Evidence (`BR-05 v2.0`)

- **Evidence IDs:**
  - `EV-L7-GREEN-01`: `BR-05 v2.0` new/revised tests passing (`tests/registrations.test.ts`: `10 passed | 0 failed | 0 skipped`)
  - `EV-L7-REG-01`: Full Sprint 1 backend + frontend regression suite passing (`37/37` backend tests across 5 suites + `5/5` frontend tests across 2 suites + clean `tsc` and `vite build`)
- **Timestamp:** `2026-11-29 11:22:03 +07:00`
- **Branch:** `lab7/41-br05-v2` (PR `#47` targeting `staging`, branched from `7480e6c` / tree-identical to `e6aad26` PR `#40`)
- **Accepted Sprint 1 Baseline:** Tag `v1.0.0-sprint1` (`0b953db`)
- **Database Engine:** PostgreSQL 18 (ephemeral local test instance on port `55432`, schema `20261111000000_init`)

---

## 1. Implementation Summary
- `server/src/routes/registrations.routes.ts`:
  - Added `ScheduleConflictError` returning `409 Conflict` with `{ error, code: "SCHEDULE_CONFLICT", conflictingEvent: { id, title, startAt, endAt } }`.
  - Updated `registerHandler` transaction to acquire exclusive row locks in strict global order **`User -> Event`** (`SELECT id FROM "User" ... FOR UPDATE` before `SELECT ... FROM "Event" ... FOR UPDATE`), then enforce `PUBLISHED` (`404`), duplicate (`409`), half-open `[startAt, endAt)` schedule overlap (`409 SCHEDULE_CONFLICT`), and capacity (`409`).
- `server/src/routes/events.routes.ts`:
  - Updated `GET /api/events` to compute `scheduleConflict` (`null` or `{ eventId, title, startAt, endAt }`) for authenticated `PARTICIPANT`s (`null` for `ORGANIZER`s).
- `client/src/types.ts` & `client/src/App.tsx`:
  - Added `ScheduleConflict` typing on `EventItem` and an inline schedule-conflict warning badge on overlapping event cards in the Event Catalog.

---

## 2. Executed Commands & Results

### 2.1 Backend Test Suite & Build (`EV-L7-GREEN-01` + `EV-L7-REG-01`)
```powershell
$env:DATABASE_URL="postgresql://postgres@127.0.0.1:55432/eventreg_test?schema=public"
npx prisma migrate deploy
npm test
npm run build
```
*(Executed from `server/` -> `vitest run --no-file-parallelism` + `tsc`)*

- **Result:** **`Test Files 5 passed (5)` | `Tests 37 passed (37)` | `0 failed` | `0 skipped`**
  - `tests/registrations.test.ts`: **10 passed** (`TEST-F03-01`–`06` Sprint 1 preserved + `TEST-F03-08`–`11` `BR-05 v2.0`)
  - `tests/events.test.ts`: **6 passed** (`F-02` event creation, publish, bounds, capacity monotonicity, ownership)
  - `tests/auth.test.ts`: **7 passed** (`F-01` bcrypt, login, session TTL, logout, `401`)
  - `tests/roster-and-health.test.ts`: **5 passed** (`F-04` owner-only roster, `/api/health`, `/api/ready` `503`)
  - `tests/seed-config.test.ts`: **9 passed** (env-driven seed configuration)
- **Backend TypeScript Build (`tsc`):** Exited `0` (clean).

```text
> cpe334-event-registration-server@1.0.0 test
> vitest run --no-file-parallelism

 RUN  v2.1.9 C:/Users/Lenovo/Documents/midterm/cpe334-lab7/server

 ✓ tests/registrations.test.ts (10 tests) 1346ms
 ✓ tests/events.test.ts (6 tests) 885ms
 ✓ tests/auth.test.ts (7 tests) 1430ms
   ✓ F-01: Authentication and Session Lifecycle > TEST-F01-01: stores passwords as salted bcrypt hashes and never matches plaintext 520ms
 ✓ tests/roster-and-health.test.ts (5 tests) 679ms
 ✓ tests/seed-config.test.ts (9 tests) 7ms

 Test Files  5 passed (5)
      Tests  37 passed (37)
   Start at  11:22:03
   Duration  5.75s (transform 240ms, setup 0ms, collect 855ms, tests 4.35s, environment 0ms, prepare 231ms)
```

### 2.2 Frontend Test Suite & Production Build
```powershell
npm test
npm run build
```
*(Executed from `client/` -> `vitest run` + `tsc && vite build`)*

- **Result:** **`Test Files 2 passed (2)` | `Tests 5 passed (5)` | `0 failed` | `0 skipped`**
- **Frontend Build (`tsc && vite build`):** Exited `0` (`33 modules transformed`, built in `699ms`).

```text
> cpe334-event-registration-client@1.0.0 test
> vitest run

 RUN  v2.1.9 C:/Users/Lenovo/Documents/midterm/cpe334-lab7/client

 ✓ src/demoLogin.test.ts (3 tests) 2ms
 ✓ src/App.test.tsx (2 tests) 2ms

 Test Files  2 passed (2)
      Tests  5 passed (5)
   Start at  11:22:21
   Duration  1.01s (transform 96ms, setup 0ms, collect 148ms, tests 4ms, environment 0ms, prepare 860ms)
```
