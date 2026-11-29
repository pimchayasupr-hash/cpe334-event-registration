# CPE334 Lab 7 — Part A: Change Request & Impact Analysis (`BR-05 v2.0`)

- **Course:** CPE 334 Introduction to Software Engineering in the Age of AI Agents (Semester 1/2026)
- **Change Request ID:** `CR-BR05-v2.0` (GitHub Issue `#41`)
- **Feature Scope:** `F-03` (Participant Event Registration & Concurrency Protection) and `F-02` (`GET /api/events` discovery payload)
- **Target Branch:** `lab7/41-br05-v2` (branched from `origin/staging` at `7480e6c`, tree-identical to Pre-change `origin/main` commit `e6aad26` from PR `#40`)
- **Accepted Sprint 1 Baseline:** Tag `v1.0.0-sprint1` (`0b953db`)
- **Actual Pre-Change Deployed Commit:** `e6aad26` (PR `#40` on `main`; deployed Cloud Run revision `sdb3eb069-00002-mct`)
- **Intervening Development (`0b953db` → `e6aad26`):** Lab 5 deployment scripts, secret-binding fixes, and Lab 5 documentation (`deploy/`, `docs/labs/lab05/`, `scripts/`). **Zero changes** were made to Sprint 1 `BR-05` domain logic, registration transactions, or event scheduling rules.

---

## 1. Change Request Summary (`BR-05 v1.0` → `BR-05 v2.0`)

### 1.1 Reason for Change
In Sprint 1 (`BR-05 v1.0`), the system only prevented a `PARTICIPANT` from registering twice for the exact same event (`(eventId, userId)`). However, a student could still register for two **different** workshops whose schedules overlap, causing double-booked attendance and wasted seats in limited-capacity labs (`1..500` seats). `BR-05 v2.0` closes this gap by preventing overlapping `ACTIVE` registrations for the same participant while preserving back-to-back attendance.

### 1.2 Old Rule vs. New Rule Specification

| Aspect | Old Rule (`BR-05 v1.0`, Sprint 1 Baseline) | New Rule (`BR-05 v2.0`, Lab 7 Change Request) |
|---|---|---|
| **Duplicate Same-Event** | At most 1 `ACTIVE` registration per `(eventId, userId)`; duplicate returns `409 Conflict`. | **Preserved:** At most 1 `ACTIVE` registration per `(eventId, userId)`; duplicate returns `409 Conflict` (`"Already registered for this event"`). |
| **Cross-Event Schedule Overlap** | Not checked; a `PARTICIPANT` can hold multiple `ACTIVE` registrations with overlapping `[startAt, endAt)` windows. | **Added:** A `PARTICIPANT` cannot hold two `ACTIVE` registrations whose `[startAt, endAt)` intervals overlap. |
| **Overlap Predicate (Half-Open Interval)** | N/A | Half-open interval `[startAt, endAt)`: two events `existing` and `target` overlap iff `existing.startAt < target.endAt AND existing.endAt > target.startAt`. |
| **Touching Boundary (`endAt == startAt`)** | Allowed (no check). | **Explicitly Allowed:** Back-to-back events where `existing.endAt === target.startAt` or `target.endAt === existing.startAt` do **not** overlap (`201 Created`). |
| **Conflict Response Payload** | `409 { "error": "..." }` | `409 Conflict` with structured JSON:<br>`{ "error": "Schedule conflict with an existing active registration", "code": "SCHEDULE_CONFLICT", "conflictingEvent": { "id", "title", "startAt", "endAt" } }` |
| **Check Precedence** | `404` (Not found / `DRAFT`) → `409` (Duplicate) → `409` (Full capacity) → `201`. | `404` (Not found / `DRAFT`) → `409` (Duplicate) → `409` (`SCHEDULE_CONFLICT`) → `409` (Full capacity) → `201`. |
| **Concurrency Lock Ordering** | Locks only `Event` row (`SELECT ... FROM "Event" FOR UPDATE`). | **Deterministic Lock Hierarchy `User -> Event`:** Lock `User` row first (`SELECT id FROM "User" WHERE id = $userId FOR UPDATE`), then lock `Event` row (`SELECT id, status, capacity, "startAt", "endAt" FROM "Event" WHERE id = $eventId FOR UPDATE`). Prevents deadlocks and serializes same-user concurrent overlap races (`NFR-03`). |
| **Catalog Discovery (`GET /api/events`)** | Returns event fields + `activeRegistrationsCount`, `remainingSeats`. | Adds `scheduleConflict`: `null` or `{ eventId, title, startAt, endAt }` for authenticated `PARTICIPANT`s (matching first overlapping `ACTIVE` registration excluding the event itself); always `null` for `ORGANIZER`s. |

### 1.3 Instructor / TA Approval Record
- **GitHub Issue:** `#41` — `[Lab 7 CR] BR-05 v2.0: Schedule-Overlap Prevention`
- **Status:** Pending / Recorded upon TA/Instructor sign-off
- **Approver:** *(To be filled with Instructor/TA name)*
- **Approval Date:** *(To be filled with approval date before implementation commit)*

---

## 2. Impact Traceability Table

| Req / AC ID | Feature | Affected SRS / Feature SDS / System SDS Sections | STS Test IDs | Affected Code Modules (Planned) | Callers / UI / API / Roles / DB & Migration Impact (with N/A Reasons) |
|---|---|---|---|---|---|
| **FR-03** | `F-02` | `docs/srs.md` §3 (`FR-03`)<br>`docs/sprints/sprint-1/f-02-event-management.md` §1.1, §2.2<br>`docs/system-sds.md` §5.2 | `TEST-F03-11` | `server/src/routes/events.routes.ts` (`GET /api/events`) | **API:** Adds `scheduleConflict` field to each event item.<br>**Roles:** Computed for `PARTICIPANT`; `null` for `ORGANIZER`.<br>**UI (`client/src/App.tsx`, `client/src/types.ts`):** Optional conflict badge/warning on catalog cards; existing `EventItem` consumers ignore unknown fields safely.<br>**DB/Migration:** **N/A** — uses existing `Event` and `Registration` tables. |
| **FR-04** | `F-03` | `docs/srs.md` §3 (`FR-04`)<br>`docs/sprints/sprint-1/f-03-registration-concurrency.md` §1.1, §2.2 | `TEST-F03-01`, `TEST-F03-08`–`10` | `server/src/routes/registrations.routes.ts` (`POST /api/events/:id/registrations`, `/register`) | **Callers:** `client/src/api.ts` (`registerForEvent`) reads `data.error`; compatible with `409` JSON envelope.<br>**Roles:** `PARTICIPANT` only (`ORGANIZER` still `403`, unauthenticated still `401`).<br>**DB/Migration:** **N/A** — no new columns or tables. |
| **BR-05 (v2.0)** | `F-03` | `docs/srs.md` §5 (`BR-05 v2.0`)<br>`docs/sprints/sprint-1/f-03-registration-concurrency.md` §1.1–1.2, §2.2<br>`docs/system-sds.md` §4.2, §4.3, §5.2, §7 | `TEST-F03-02`, `TEST-F03-08`, `TEST-F03-09`, `TEST-F03-10` | `server/src/routes/registrations.routes.ts` | **API:** Rejects overlapping registration with `409` + `code: "SCHEDULE_CONFLICT"` + `conflictingEvent`.<br>**DB Schema / Prisma Migration:** **N/A** — `Event` already stores `startAt`/`endAt` (`DateTime`), `Registration` already stores `(userId, eventId, status)` with `@@index([userId])` and `@@unique([eventId, userId])`.<br>**Historical / Seed Data Migration:** **N/A** — `server/prisma/seed.ts` seeds events 7 days apart (`+7d`, `+14d`, `+21d`) with zero overlaps; any historical overlapping rows remain readable via `GET /api/registrations/me`. |
| **NFR-03** | `F-03` | `docs/srs.md` §6 (`NFR-03`)<br>`docs/system-sds.md` §7 (`User -> Event` lock hierarchy) | `TEST-F03-04`, `TEST-F03-10` | `server/src/routes/registrations.routes.ts` | **Concurrency:** Adds `SELECT id FROM "User" WHERE id = $userId FOR UPDATE` before `SELECT ... FROM "Event" ... FOR UPDATE` so same-user concurrent overlap requests serialize without deadlocks.<br>**Migration:** **N/A** — `User.id` and `Event.id` primary keys already support row-level `FOR UPDATE`. |
| **AC-F03-04** | `F-03` | `docs/sprints/sprint-1/f-03-registration-concurrency.md` §3 (`AC-F03-04`)<br>`docs/system-sds.md` §7 | `TEST-F03-04` | `server/src/routes/registrations.routes.ts` | **Preserved Regression:** 5 distinct participants (`P1`–`P5`) lock distinct `User` rows concurrently and contend only on the shared `Event` row, preserving exact `1` x `201` and `4` x `409` behavior. |
| **AC-F03-08** | `F-03` | `docs/sprints/sprint-1/f-03-registration-concurrency.md` §3 (`AC-F03-08`) | `TEST-F03-08` | `server/src/routes/registrations.routes.ts` | **API:** Partial, contained, and identical `[startAt, endAt)` overlaps return `409`, `code: "SCHEDULE_CONFLICT"`, `conflictingEvent`; DB count remains `1`. |
| **AC-F03-09** | `F-03` | `docs/sprints/sprint-1/f-03-registration-concurrency.md` §3 (`AC-F03-09`) | `TEST-F03-09` | `server/src/routes/registrations.routes.ts` | **API:** Touching back-to-back events (`existing.endAt == target.startAt` or `target.endAt == existing.startAt`) succeed with `201 Created`. |
| **AC-F03-10** | `F-03` | `docs/sprints/sprint-1/f-03-registration-concurrency.md` §3 (`AC-F03-10`) | `TEST-F03-10` | `server/src/routes/registrations.routes.ts` | **Concurrency:** Simultaneous `POST`s by the same `PARTICIPANT` to two overlapping events serialize on `User` row lock: `1` x `201`, `1` x `409` (`SCHEDULE_CONFLICT`), zero deadlocks. |
| **AC-F03-11** | `F-02`, `F-03` | `docs/sprints/sprint-1/f-03-registration-concurrency.md` §3 (`AC-F03-11`)<br>`docs/sprints/sprint-1/f-02-event-management.md` §2.2 | `TEST-F03-11` | `server/src/routes/events.routes.ts` | **API / Roles:** `GET /api/events` populates `scheduleConflict` for `PARTICIPANT` on overlapping events (excluding the event itself and touching boundaries) and returns `null` for `ORGANIZER`. |

---

## 3. Preserved Sprint 1 Behavior & Regression Protection Plan

The following Sprint 1 behaviors **must remain unchanged** after implementing `BR-05 v2.0`:

1. **Authentication & Session Lifecycle (`F-01`):** Login, `/api/auth/me`, 8-hour TTL, logout revocation, `bcrypt` hashing, `401` on missing/expired sessions.
   - *Protected by:* `server/tests/auth.test.ts`
2. **Event Management & Ownership (`F-02`):** `DRAFT` creation, future-start `PUBLISH` guard, capacity bounds `1..500`, capacity monotonicity (`newCapacity >= activeCount`), `DRAFT` hidden (`404`) from participants, `403` for `PARTICIPANT` or non-owning `ORGANIZER`.
   - *Protected by:* `server/tests/events.test.ts`
3. **Core Registration, Duplicate, Full Capacity, & Last-Seat Concurrency (`F-03`):**
   - `TEST-F03-01`: Happy-path registration (`201`) and `GET /api/registrations/me`.
   - `TEST-F03-02`: Duplicate same-event registration still returns `409` with `'Already registered'` (not `SCHEDULE_CONFLICT`).
   - `TEST-F03-03`: Full capacity returns `409` (`'full capacity'`).
   - `TEST-F03-04` (`AC-F03-04`, `NFR-03`): 5 concurrent participants on a 1-seat event → strictly `1` x `201`, `4` x `409`, DB count = `1`.
   - `TEST-F03-05`: `DRAFT` registration rejected with `404`.
   - `TEST-F03-06`: Participant registration privacy isolation and `ORGANIZER` `403` on registration endpoints.
   - *Protected by:* `server/tests/registrations.test.ts`
4. **Organizer Roster & Readiness Probes (`F-04`):** Owner-only roster (`GET /api/events/:id/registrations`), `403` for non-owners/participants, `/api/health` and `/api/ready` (`503` on DB down).
   - *Protected by:* `server/tests/roster-and-health.test.ts`
