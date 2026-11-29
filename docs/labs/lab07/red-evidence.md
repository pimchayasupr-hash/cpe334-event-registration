# CPE334 Lab 7 — Part B: Pre-Implementation RED Evidence (`BR-05 v2.0`)

- **Evidence ID:** `EV-L7-RED-01`
- **Timestamp:** `2026-11-29 10:55:23 +07:00`
- **Accepted Sprint 1 Baseline:** Tag `v1.0.0-sprint1` (`0b953db`)
- **Pre-Change Implementation Commit:** `7480e6c` (HEAD of `lab7/41-br05-v2` / `origin/staging`, tree-identical to `origin/main` `e6aad26` from PR `#40`)
- **Test File:** `server/tests/registrations.test.ts` (`TEST-F03-01`–`TEST-F03-06`, `TEST-F03-08`–`TEST-F03-11`)
- **Database Engine:** PostgreSQL 18 (ephemeral local test instance on port `55432`, migrated via `npx prisma migrate deploy` with `20261111000000_init`)

---

## 1. Executed Command

```powershell
$env:DATABASE_URL="postgresql://postgres@127.0.0.1:55432/eventreg_test?schema=public"
npx prisma migrate deploy
npm test -- tests/registrations.test.ts
```
*(Executed from `server/` -> `vitest run --no-file-parallelism tests/registrations.test.ts`)*

---

## 2. Result Summary

- **Test Files:** `1 failed (1)`
- **Tests:** **`3 failed | 7 passed | 0 skipped (10)`**
  - **Passed (7):** `TEST-F03-01`, `TEST-F03-02`, `TEST-F03-03`, `TEST-F03-04`, `TEST-F03-05`, `TEST-F03-06` (all existing Sprint 1 tests), and `TEST-F03-09` (touching back-to-back boundary `endAt === startAt`, which passes because the old code does not reject non-overlapping events).
  - **Failed (3 — Genuine RED Evidence):**
    1. `TEST-F03-08`: Expected `409` (`SCHEDULE_CONFLICT`) for overlapping event registration, received `201 Created`.
    2. `TEST-F03-10`: Expected `1` of `2` concurrent overlapping registrations to succeed (`201`), received `2` (`201` on both).
    3. `TEST-F03-11`: Expected `scheduleConflict` object on `GET /api/events` for conflicting event, received `undefined`.

This confirms the failure is **strictly due to the missing `BR-05 v2.0` implementation** on pre-change code (`e6aad26` / `7480e6c`), with **zero** compile errors or broken fixtures.

---

## 3. Verbatim Vitest Output

```text
> cpe334-event-registration-server@1.0.0 test
> vitest run --no-file-parallelism tests/registrations.test.ts

The CJS build of Vite's Node API is deprecated. See https://vite.dev/guide/troubleshooting.html#vite-cjs-node-api-deprecated for more details.

 RUN  v2.1.9 C:/Users/Lenovo/Documents/midterm/cpe334-lab7/server

 ❯ tests/registrations.test.ts (10 tests | 3 failed) 1697ms
   ✓ F-03: Participant Registration, Capacity Enforcement, and Concurrency Protection > TEST-F03-01: registers successfully, creates ACTIVE record, and retrieves via GET /api/registrations/me 476ms
   × F-03: Participant Registration, Capacity Enforcement, and Concurrency Protection > TEST-F03-08: rejects partial, contained, and identical overlapping registrations with 409 SCHEDULE_CONFLICT while preserving duplicate and role checks 154ms
     → expected 201 to be 409 // Object.is equality
   × F-03: Participant Registration, Capacity Enforcement, and Concurrency Protection > TEST-F03-10: serializes concurrent registrations by the same user to two overlapping events (1x 201, 1x 409 SCHEDULE_CONFLICT) 82ms
     → expected 2 to be 1 // Object.is equality
   × F-03: Participant Registration, Capacity Enforcement, and Concurrency Protection > TEST-F03-11: returns scheduleConflict on GET /api/events for conflicting events for PARTICIPANT and null for ORGANIZER 97ms
     → expected undefined to deeply equal { …(4) }

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 3 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/registrations.test.ts > F-03: Participant Registration, Capacity Enforcement, and Concurrency Protection > TEST-F03-08: rejects partial, contained, and identical overlapping registrations with 409 SCHEDULE_CONFLICT while preserving duplicate and role checks
AssertionError: expected 201 to be 409 // Object.is equality

- Expected
+ Received

- 409
+ 201

 ❯ tests/registrations.test.ts:331:26
    329|         .set('Cookie', `sid=${participantASid}`);
    330| 
    331|       expect(res.status).toBe(409);
       |                          ^
    332|       expect(res.body.code).toBe('SCHEDULE_CONFLICT');
    333|       expect(res.body.conflictingEvent).toEqual({

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/3]⎯

 FAIL  tests/registrations.test.ts > F-03: Participant Registration, Capacity Enforcement, and Concurrency Protection > TEST-F03-10: serializes concurrent registrations by the same user to two overlapping events (1x 201, 1x 409 SCHEDULE_CONFLICT)
AssertionError: expected 2 to be 1 // Object.is equality

- Expected
+ Received

- 1
+ 2

 ❯ tests/registrations.test.ts:476:28
    474|     const conflicted = responses.filter((r) => r.status === 409);
    475| 
    476|     expect(created.length).toBe(1);
       |                            ^
    477|     expect(conflicted.length).toBe(1);
    478|     expect(conflicted[0].body.code).toBe('SCHEDULE_CONFLICT');

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/3]⎯

 FAIL  tests/registrations.test.ts > F-03: Participant Registration, Capacity Enforcement, and Concurrency Protection > TEST-F03-11: returns scheduleConflict on GET /api/events for conflicting events for PARTICIPANT and null for ORGANIZER
AssertionError: expected undefined to deeply equal { …(4) }

- Expected: 
Object {
  "endAt": "2026-12-15T15:55:25.986Z",
  "eventId": "956bd561-d702-4632-bd70-e641630d778d",
  "startAt": "2026-12-15T13:55:25.986Z",
  "title": "Catalog Base Event 10-12",
}

+ Received: 
undefined

 ❯ tests/registrations.test.ts:550:56
    548| 
    549|     const byId = new Map<string, any>(partListRes.body.events.map((e: …
    550|     expect(byId.get(overlapEvent.id).scheduleConflict).toEqual({
       |                                                        ^
    551|       eventId: baseEvent.id,
    552|       title: baseEvent.title,

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[3/3]⎯

 Test Files  1 failed (1)
      Tests  3 failed | 7 passed (10)
   Start at  10:55:23
   Duration  2.56s (transform 101ms, setup 0ms, collect 483ms, tests 1.70s, environment 0ms, prepare 136ms)
```
