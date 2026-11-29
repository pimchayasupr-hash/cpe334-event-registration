# Sprint 1 Feature Engineering Contract — F-03: Participant Event Registration, Capacity Enforcement, and Concurrency Protection

- **Feature ID:** `F-03`
- **Feature Name:** Participant Event Registration, Own Registrations View, Capacity Enforcement, and Last-Seat Concurrency Protection
- **Target Sprint:** Sprint 1 (Deliverable 1 Baseline) + Lab 7 CR (`BR-05 v2.0`)
- **Linked Requirements:** `FR-03`, `FR-04`, `FR-05`, `BR-03`, `BR-04`, `BR-05` (`v2.0`), `BR-06`, `BR-07`, `NFR-03`, `NFR-04`, `AD-05`
- **Contract Version:** `v2.0` (Lab 7 CR: `BR-05 v2.0` — Schedule-Overlap Prevention; supersedes `v1.0`)

---

## 1. Feature-Level Software Design Specification (Feature SDS)

### 1.1 Overview and Workflow
`F-03` allows authenticated `PARTICIPANT` users to register for `PUBLISHED` workshops/seminars and inspect their own persisted registrations while guaranteeing zero overbooking and zero duplicate active registrations:
1. **Submit Registration (`POST /api/events/:id/registrations`):**
   - Requires an authenticated `PARTICIPANT` (`BR-06`).
   - Runs inside an interactive PostgreSQL transaction (`prisma.$transaction`) using **deterministic lock ordering (`User -> Event`)**:
     1. Acquires an exclusive row-level lock on the `User` row first (`SELECT id FROM "User" WHERE id = $userId::uuid FOR UPDATE`) to serialize concurrent registration requests from the same participant (`BR-05 v2.0`, `NFR-03`).
     2. Acquires an exclusive row-level lock on the target `Event` row second (`SELECT id, status, capacity, "startAt", "endAt" FROM "Event" WHERE id = $eventId::uuid FOR UPDATE`) to serialize last-seat contention (`BR-04`, `NFR-03`).
   - Check precedence inside the lock boundary:
     1. Verifies that the event exists and has `status == 'PUBLISHED'` (if `DRAFT` or non-existent, rejects with `404 Not Found` per `BR-03`).
     2. Checks whether a registration already exists for `(eventId, userId)` (additionally enforced by `@@unique([eventId, userId])` per `BR-05` and `AD-05`); if present, aborts with `409 Conflict` (`"Already registered for this event"`).
     3. *(v2.0)* Checks whether the participant already has any `ACTIVE` registration (`eventId != target.id`) whose event schedule overlaps the target event using the half-open interval `[startAt, endAt)` predicate: `existing.startAt < target.endAt AND existing.endAt > target.startAt` (`BR-05 v2.0`). If an overlap exists, aborts with `409 Conflict` and JSON `{ error: "Schedule conflict with an existing active registration", code: "SCHEDULE_CONFLICT", conflictingEvent: { id, title, startAt, endAt } }`.
     4. Counts `ACTIVE` registrations for `eventId`. If `activeCount >= event.capacity`, aborts with `409 Conflict` (`"Event is at full capacity"`).
   - Inserts a new `Registration` row with `status = 'ACTIVE'` and commits, returning `201 Created`.
2. **View Own Registrations (`GET /api/registrations/me`):**
   - Requires an authenticated `PARTICIPANT` (`BR-06`).
   - Queries `Registration` strictly filtered by `userId = currentUser.id` (`BR-07`), joined with the associated `Event` summary (`id`, `title`, `category`, `location`, `startAt`, `endAt`, `capacity`), ordered by `createdAt DESC`.
3. **Catalog Schedule-Conflict Indicator (`GET /api/events` — `FR-03`, `BR-05 v2.0`):**
   - For an authenticated `PARTICIPANT`, each `PUBLISHED` event returned by `GET /api/events` includes `scheduleConflict`: either `null` (no overlap) or `{ eventId, title, startAt, endAt }` of the first overlapping `ACTIVE` registration (`existing.eventId != event.id` and `existing.startAt < event.endAt AND existing.endAt > event.startAt`).
   - For an authenticated `ORGANIZER`, `scheduleConflict` is always `null`.

### 1.2 Validation, Boundary Cases, and Permissions
- **Full capacity boundary (`BR-04`):** When `activeCount == capacity - 1`, one registration succeeds (`activeCount` becomes `capacity`); the next registration attempt returns `409 Conflict`.
- **Last-seat concurrency (`BR-04`, `NFR-03`):** When 5 or more distinct `PARTICIPANT` sessions concurrently send `POST /api/events/:id/registrations` for an event with `1` remaining seat, row locking serializes the checks so exactly `1` request returns `201 Created` and all remaining requests return `409 Conflict`.
- **Duplicate registration (`BR-05`, `AD-05`):** A second request from the same `PARTICIPANT` for the same event returns `409 Conflict` (`"Already registered for this event"`, without `code: "SCHEDULE_CONFLICT"`) and never creates a second row. (Per `AD-05`, Sprint 1 has no cancellation; Sprint 2 will migrate the unique constraint to a partial index on `status = 'ACTIVE'`.)
- **Schedule-overlap & touching boundary (`BR-05 v2.0`):** Half-open interval `[startAt, endAt)` overlap (`existing.startAt < target.endAt AND existing.endAt > target.startAt`) covers partial, contained, and identical time windows and returns `409 Conflict` with `code: "SCHEDULE_CONFLICT"` and `conflictingEvent`. Back-to-back touching events (`existing.endAt == target.startAt` or `target.endAt == existing.startAt`) do **not** overlap and are allowed (`201 Created`).
- **Same-user concurrent overlap race (`BR-05 v2.0`, `NFR-03`):** Simultaneous `POST` requests by the same `PARTICIPANT` to two overlapping events serialize on the `User` row lock (`User -> Event` lock order) so strictly `1` returns `201` and `1` returns `409 SCHEDULE_CONFLICT`.
- **Role & Privacy (`BR-06`, `BR-07`):** Unauthenticated calls return `401 Unauthorized`. `ORGANIZER` calls to `POST /api/events/:id/registrations` or `GET /api/registrations/me` return `403 Forbidden`. No endpoint allows a participant to query another user's `userId`.

---

## 2. UI, API, and Data Specifications

### 2.1 UI Behavior
- **Event Catalog & Detail (`/events`, `/events/:id`):** For `PARTICIPANT` users, shows a **Register** button when `remainingSeats > 0` and the user is not yet registered; shows an **"Already Registered"** badge if registered, or **"Full"** disabled state if `remainingSeats == 0`. *(v2.0)* When `scheduleConflict` is non-null, displays a conflict badge/hint referencing the conflicting event (`title`, `startAt`–`endAt`) and renders an inline error alert if a `409 SCHEDULE_CONFLICT` occurs.
- **My Registrations Screen (`/my-registrations`):** Lists all events the logged-in `PARTICIPANT` has registered for, showing registration status (`ACTIVE`), timestamp, and event schedule/location (or an empty-state message when none exist).

### 2.2 API Endpoint Specifications

| Method & Path | Role / Access | Request Body | Success Response | Error Responses |
|---|---|---|---|---|
| `POST /api/events/:id/registrations` | `PARTICIPANT` | None (identity derived from server session) | `201 Created`<br>`{ "registration": { "id": string, "eventId": string, "userId": string, "status": "ACTIVE", "createdAt": string } }` | `401` unauthenticated<br>`403` `ORGANIZER` role<br>`404` event not found or `DRAFT`<br>`409` duplicate registration (`"Already registered..."`), full capacity, or schedule overlap (`code: "SCHEDULE_CONFLICT"`, `conflictingEvent: { id, title, startAt, endAt }`) |
| `GET /api/registrations/me` | `PARTICIPANT` | None | `200 OK`<br>`{ "registrations": [ { "id": string, "eventId": string, "status": "ACTIVE", "createdAt": string, "event": { "id": string, "title": string, "category": string, "location": string, "startAt": string, "endAt": string, "capacity": number } } ] }` | `401` unauthenticated<br>`403` `ORGANIZER` role |
| `GET /api/events` *(also in `F-02`)* | Authenticated (`PARTICIPANT`, `ORGANIZER`) | None | `200 OK`<br>Each event includes `scheduleConflict: null \| { "eventId": string, "title": string, "startAt": string, "endAt": string }` (`null` for `ORGANIZER`) | `401` unauthenticated |

### 2.3 Data Model and Constraints (Prisma / PostgreSQL)
- **No Schema Migration Required for `BR-05 v2.0`:** `Event` (`startAt`, `endAt`), `Registration` (`eventId`, `userId`, `status`, `@@index([userId])`, `@@unique([eventId, userId])`), and `User` (`id`) already exist in `prisma/schema.prisma`.
- **`RegistrationStatus` Enum:** `ACTIVE` (Sprint 2 adds `CANCELLED`)
- **`Registration` Table:**
  - `id` (`UUID`, Primary Key)
  - `eventId` (`UUID`, Foreign Key -> `Event.id` `ON DELETE CASCADE`, Indexed)
  - `userId` (`UUID`, Foreign Key -> `User.id` `ON DELETE CASCADE`, Indexed)
  - `status` (`RegistrationStatus`, Not Null, default `'ACTIVE'`)
  - `createdAt` (`DateTime`, default `now()`)
  - **Composite Unique Constraint:** `@@unique([eventId, userId])` (`BR-05`, `AD-05`)

---

## 3. Acceptance Criteria (`AC`)

| AC ID | Criterion (Observable Expected Outcome) | Linked Req |
|---|---|---|
| **AC-F03-01** | Given an authenticated `PARTICIPANT` and a `PUBLISHED` event with `remainingSeats >= 1`, when `POST /api/events/:id/registrations` is called, then an `ACTIVE` registration row is persisted in PostgreSQL, `remainingSeats` decreases by 1, and the server responds `201 Created`. | `FR-04`, `NFR-04` |
| **AC-F03-02** | Given an authenticated `PARTICIPANT` who already has an `ACTIVE` registration for an event, when `POST /api/events/:id/registrations` is called again for the same event, then the server responds `409 Conflict` and only 1 registration row exists in PostgreSQL for `(eventId, userId)`. | `BR-05`, `AD-05` |
| **AC-F03-03** | Given a `PUBLISHED` event where `activeRegistrationsCount == capacity`, when another `PARTICIPANT` calls `POST /api/events/:id/registrations`, then the server responds `409 Conflict` and no new registration is stored. | `BR-04` |
| **AC-F03-04** | Given a `PUBLISHED` event with `capacity = 1` (or 1 seat remaining) and 5 distinct authenticated `PARTICIPANT` users submitting `POST /api/events/:id/registrations` concurrently, then exactly 1 request returns `201 Created`, 4 requests return `409 Conflict`, and PostgreSQL contains exactly 1 `ACTIVE` registration for that seat. | `BR-04`, `NFR-03` |
| **AC-F03-05** | Given a `DRAFT` event, when a `PARTICIPANT` calls `POST /api/events/:id/registrations`, then the request is rejected (`404 Not Found` or `409 Conflict`) and no registration is stored. | `BR-03` |
| **AC-F03-06** | Given `Participant A` and `Participant B` each having their own registrations, when `Participant A` calls `GET /api/registrations/me`, then the response returns `200 OK` containing only `Participant A`'s registrations and never includes `Participant B`'s records. | `FR-05`, `BR-07` |
| **AC-F03-07** | Given an authenticated `ORGANIZER` (or unauthenticated client), when calling `POST /api/events/:id/registrations` or `GET /api/registrations/me`, then the server responds `403 Forbidden` (or `401 Unauthorized`). | `BR-06`, `NFR-02` |
| **AC-F03-08** | Given an authenticated `PARTICIPANT` with an `ACTIVE` registration for `E_base` (`[10:00, 12:00)`), when they call `POST /api/events/:id/registrations` for another `PUBLISHED` event whose interval overlaps (`partial` `[11:00, 13:00)`, `contained` `[10:30, 11:30)`, or `identical` `[10:00, 12:00)`), then the server responds `409 Conflict` with `code: "SCHEDULE_CONFLICT"` and `conflictingEvent: { id: E_base.id, title: E_base.title, startAt, endAt }`, and no new registration is stored. | `FR-04`, `BR-05` (`v2.0`) |
| **AC-F03-09** | Given an authenticated `PARTICIPANT` with an `ACTIVE` registration for `E_base` (`[10:00, 12:00)`), when they call `POST /api/events/:id/registrations` for a touching back-to-back `PUBLISHED` event (`E_after` `[12:00, 14:00)` or `E_before` `[08:00, 10:00)`), then both succeed with `201 Created`. | `FR-04`, `BR-05` (`v2.0`) |
| **AC-F03-10** | Given an authenticated `PARTICIPANT` and two overlapping `PUBLISHED` events `E_race1` (`[14:00, 16:00)`) and `E_race2` (`[15:00, 17:00)`), when the participant submits `POST /api/events/:id/registrations` to both concurrently, then deterministic `User -> Event` locking serializes the requests so strictly `1` returns `201 Created`, `1` returns `409 Conflict` (`code: "SCHEDULE_CONFLICT"`), and PostgreSQL contains exactly `1` `ACTIVE` registration for that user across those two events. | `BR-05` (`v2.0`), `NFR-03` |
| **AC-F03-11** | Given an authenticated `PARTICIPANT` registered for `E_base` (`[10:00, 12:00)`) and `PUBLISHED` events `E_overlap` (`[11:00, 13:00)`) and `E_touching` (`[12:00, 14:00)`), when calling `GET /api/events`, then `E_overlap.scheduleConflict` equals `{ eventId: E_base.id, title: E_base.title, startAt, endAt }`, while `E_base.scheduleConflict` and `E_touching.scheduleConflict` are `null`; when an `ORGANIZER` calls `GET /api/events`, all items have `scheduleConflict: null`. | `FR-03`, `BR-05` (`v2.0`) |

---

## 4. Software Test Specification (`STS`)

| Test ID | Linked AC | Test Level | Preconditions / Input | Action | Expected Result |
|---|---|---|---|---|---|
| **TEST-F03-01** | `AC-F03-01`, `AC-F03-06` | API/DB Integration | `PUBLISHED` event (`capacity: 10`); logged-in `Participant A` | Call `POST /api/events/:id/registrations` then `GET /api/registrations/me` | `201 Created` on register; `GET /api/registrations/me` returns 1 item matching `eventId` and `userId = Participant A` |
| **TEST-F03-02** | `AC-F03-02` | API/DB Integration | `Participant A` already registered for `Event 1` | `Participant A` calls `POST /api/events/:id/registrations` a second time (and concurrent duplicate attempt) | Returns `409 Conflict`; DB query confirms count for `(eventId, Participant A)` is `1` |
| **TEST-F03-03** | `AC-F03-03` | API/DB Integration | `PUBLISHED` event with `capacity: 1` already filled by `Participant A` | `Participant B` calls `POST /api/events/:id/registrations` | Returns `409 Conflict`; DB active registration count remains `1` |
| **TEST-F03-04** | `AC-F03-04`, `NFR-03` | API Concurrency Integration | `PUBLISHED` event with `capacity: 1` (0 current registrations); 5 logged-in `PARTICIPANT` sessions (`P1`..`P5`) | Fire 5 simultaneous `POST /api/events/:id/registrations` requests via `Promise.all` | Exactly one status is `201`, four statuses are `409`, and `prisma.registration.count({ where: { eventId } }) === 1` |
| **TEST-F03-05** | `AC-F03-05` | API/DB Integration | `DRAFT` event in DB; logged-in `Participant A` | Call `POST /api/events/:draftId/registrations` | Rejected with `404 Not Found`; 0 registrations in DB |
| **TEST-F03-06** | `AC-F03-06`, `AC-F03-07` | API/DB Integration | `Participant A` registered for `Event 1`; `Participant B` registered for `Event 2`; logged-in `ORGANIZER` | `Participant A` calls `GET /api/registrations/me`; `ORGANIZER` calls `POST /api/events/:id/registrations` and `GET /api/registrations/me` | `Participant A` receives only `Event 1` registration; `ORGANIZER` receives `403 Forbidden` on both calls |
| **TEST-F03-07** | `AC-F03-01`, `AC-F03-06` | UI / E2E | Logged-in `PARTICIPANT` in browser; `PUBLISHED` event available | Click **Register** on event card, then navigate to **My Registrations** | Remaining seats decrement by 1, badge changes to **Registered**, and event appears in **My Registrations** |
| **TEST-F03-08** | `AC-F03-08` | API/DB Integration | `Participant A` registered for `E_base` (`10:00–12:00`); overlapping `PUBLISHED` events `E_partial` (`11:00–13:00`), `E_contained` (`10:30–11:30`), `E_identical` (`10:00–12:00`) | `Participant A` calls `POST /api/events/:id/registrations` for each overlapping event; also retry duplicate on `E_base` and `POST` as `ORGANIZER` | Overlapping events return `409`, `code: "SCHEDULE_CONFLICT"`, and `conflictingEvent` matching `E_base`; DB count remains `1`; duplicate still returns `409` `"Already registered"` and `ORGANIZER` returns `403` |
| **TEST-F03-09** | `AC-F03-09` | API/DB Integration | `Participant A`; `E_base` (`10:00–12:00`), `E_after` (`12:00–14:00`), `E_before` (`08:00–10:00`) | `Participant A` registers for `E_base`, then `E_after`, then `E_before` | All 3 requests return `201 Created`; DB count for `Participant A` is `3` |
| **TEST-F03-10** | `AC-F03-10`, `NFR-03` | API Concurrency Integration | `Participant A`; two overlapping `PUBLISHED` events `E_race1` (`14:00–16:00`) and `E_race2` (`15:00–17:00`) | Fire simultaneous `POST /api/events/:id/registrations` by `Participant A` to both events via `Promise.all` | Strictly `1` status is `201`, `1` status is `409` with `code: "SCHEDULE_CONFLICT"`, and DB count for `Participant A` across `[E_race1, E_race2]` is `1` |
| **TEST-F03-11** | `AC-F03-11`, `FR-03` | API/DB Integration | `Participant A` registered for `E_base` (`10:00–12:00`); `E_overlap` (`11:00–13:00`) and `E_touching` (`12:00–14:00`); logged-in `ORGANIZER` | Call `GET /api/events` as `Participant A` and as `ORGANIZER` | For `Participant A`: `E_overlap.scheduleConflict` matches `E_base`, `E_base.scheduleConflict === null`, `E_touching.scheduleConflict === null`; for `ORGANIZER`: all `scheduleConflict === null` |

---

## 5. Product Definition of Done (DoD) and Revision History

### 5.1 Definition of Done
1. Feature contract (`docs/sprints/sprint-1/f-03-registration-concurrency.md`) committed and reviewed prior to implementation.
2. Automated tests (`TEST-F03-01` through `TEST-F03-07`, including the parallel concurrency test `TEST-F03-04`) implemented using TDD (Red failing test commit followed by Green implementation commit).
3. All integration, concurrency, and UI tests passing against PostgreSQL.
4. Pull Request reviewed and approved by the teammate on GitHub and merged into `staging`.

### 5.2 Contract Revision History

| Version | Date | Author | Summary of Change |
|---|---|---|---|
| `v1.0` | 2026-11-09 | Pimchaya Suprateravarnit | Initial pre-implementation contract for `F-03: Participant Event Registration, Capacity Enforcement, and Concurrency Protection`. |
| `v2.0` | 2026-11-29 | Pimchaya Suprateravarnit & Suphattra Kongsiriphat | **Lab 7 CR (`BR-05 v2.0`):** Added half-open `[startAt, endAt)` schedule-overlap prevention, `409 SCHEDULE_CONFLICT` payload, `User -> Event` lock ordering, `GET /api/events` `scheduleConflict` indicator, `AC-F03-08`–`11`, and `TEST-F03-08`–`11`. |
