# Requirements-to-Feature-to-Test Traceability Matrix (Current Baseline)

- **Course:** CPE 334 Introduction to Software Engineering in the Age of AI Agents (Semester 1/2026)
- **Theme:** Theme 3 — Event Registration and Attendance System (Faculty Workshops & Seminars)
- **Baseline Commit (`staging` / `main`):** `staging` `1eb3379` (PR `#54` Sprint 3 `F-08`/`F-09` merged) | `main` `ad95bdc` (PR `#52` Sprint 1–2 `F-01`–`F-07` + Lab 7 `BR-05 v2.0` released)
- **Truthfulness Rule:** Every requirement distinguishes behavior already released on `main` (`ad95bdc`) from Sprint 3 behavior implemented on `staging` (`1eb3379`, PR `#54` CI `48276971398` PASS) whose final `main` confirmation is tracked in Final PDF Part D.

---

## 1. Unified Traceability Matrix (`FR`, `BR`, `NFR`)

| Requirement | Feature / Owner | Sprint | AC / NFR Check | Planned Tests | Actual Test File / Measurement | Result | Version |
|---|---|---|---|---|---|---|---|
| **FR-01** | `F-01` (Pimchaya & Suphattra) | Sprint 1 | `AC-F01-01`–`07` (Implemented) | `TEST-F01-01`–`08` | `server/tests/auth.test.ts` (7 tests) | **PASS** (`7/7`) | `main` `ad95bdc` |
| **FR-02** | `F-02` (Pimchaya & Suphattra) | Sprint 1 | `AC-F02-01`–`04`, `06` (Implemented) | `TEST-F02-01`–`03`, `05`, `08` | `server/tests/events.test.ts` (6 tests), `client/src/App.test.tsx` | **PASS** (`6/6`) | `main` `ad95bdc` |
| **FR-03** | `F-02` (Pimchaya & Suphattra) | Sprint 1 | `AC-F02-03`, `05` (Implemented) | `TEST-F02-02`, `04`, `08` | `server/tests/events.test.ts` | **PASS** | `main` `ad95bdc` |
| **FR-04** | `F-03` (Pimchaya & Suphattra) | Sprint 1 + Lab 7 | `AC-F03-01` (Implemented) | `TEST-F03-01`, `07` | `server/tests/registrations.test.ts` (10 tests incl. `BR-05 v2.0`) | **PASS** (`10/10`) | `main` `ad95bdc` |
| **FR-05** | `F-03`, `F-05` (Pimchaya) | Sprint 1 & 2 | `AC-F03-06`, `AC-F05-07` (Implemented) | `TEST-F03-01`, `06`, `TEST-F05-01` | `server/tests/registrations.test.ts`, `server/tests/f05-cancellation.test.ts` | **PASS** | `main` `ad95bdc` |
| **FR-06** | `F-04` (Pimchaya & Suphattra) | Sprint 1 | `AC-F04-01`, `02` (Implemented) | `TEST-F04-01`, `06` | `server/tests/roster-and-health.test.ts` (5 tests) | **PASS** (`5/5`) | `main` `ad95bdc` |
| **FR-07** | `F-05` (Pimchaya, reviewed by Suphattra) | Sprint 2 | `AC-F05-01`–`07` (Implemented) | `TEST-F05-01`–`07` | `server/tests/f05-cancellation.test.ts` (6 tests), `client/src/App.test.tsx` (`TEST-F05-07`) | **PASS** (`7/7`) | `main` `ad95bdc` (PR #45 -> #52) |
| **FR-08** | `F-06` (Pimchaya, reviewed by Suphattra) | Sprint 2 | `AC-F06-01`–`06` (Implemented) | `TEST-F06-01`–`05` | `server/tests/f06-deadline.test.ts` (5 tests) | **PASS** (`5/5`) | `main` `ad95bdc` (PR #45 -> #52) |
| **FR-09** | `F-07` (Pimchaya, reviewed by Suphattra) | Sprint 2 | `AC-F07-01`–`06` (Implemented) | `TEST-F07-01`–`06` | `server/tests/f07-event-edit-close-filter.test.ts` (5 tests), `client/src/App.test.tsx` (`TEST-F07-06`) | **PASS** (`6/6`) | `main` `ad95bdc` (PR #51 -> #52) |
| **FR-10** | `F-08` (Suphattra, reviewed by Pimchaya) | Sprint 3 | `AC-F08-01`–`06` (Implemented บน `staging` `1eb3379`) | `TEST-F08-01`–`05` | `server/tests/f08-attendance-checkin.test.ts` (5 tests), `client/src/App.test.tsx` (`TEST-F08-F09-UI`) | **Implemented บน `staging` `1eb3379`, CI ของ PR #54 (run `48276971398`) PASS, การยืนยันบน `main` ดู PDF Part D** | `staging` `1eb3379` (PR #54) |
| **FR-11** | `F-09` (Suphattra, reviewed by Pimchaya) | Sprint 3 | `AC-F09-01`–`04` (Implemented บน `staging` `1eb3379`) | `TEST-F09-01`–`03` | `server/tests/f09-attendance-summary.test.ts` (3 tests), `client/src/App.test.tsx` (`TEST-F08-F09-UI`) | **Implemented บน `staging` `1eb3379`, CI ของ PR #54 (run `48276971398`) PASS, การยืนยันบน `main` ดู PDF Part D** | `staging` `1eb3379` (PR #54) |
| **BR-01** | `F-02`, `F-07` | Sprint 1 & 2 | `AC-F02-01`, `02`, `06`, `AC-F07-02` (Implemented) | `TEST-F02-01`, `03`, `05`, `TEST-F07-02` | `server/tests/events.test.ts`, `f07-event-edit-close-filter.test.ts` | **PASS** | `main` `ad95bdc` |
| **BR-02** | `F-02`, `F-06`, `F-07` | Sprint 1 & 2 | `AC-F02-02`–`04`, `AC-F06-02`–`03`, `AC-F07-02` (Implemented) | `TEST-F02-01`–`03`, `TEST-F06-01`–`02`, `TEST-F07-02` | `server/tests/events.test.ts`, `f06-deadline.test.ts`, `f07-event-edit-close-filter.test.ts` | **PASS** | `main` `ad95bdc` |
| **BR-03** | `F-02`, `F-03`, `F-07` | Sprint 1 & 2 | `AC-F02-05`, `AC-F03-05`, `AC-F07-03`, `06` (Implemented) | `TEST-F02-04`, `TEST-F03-05`, `TEST-F07-03`, `05` | `server/tests/events.test.ts`, `registrations.test.ts`, `f07-event-edit-close-filter.test.ts` | **PASS** | `main` `ad95bdc` |
| **BR-04** | `F-03`, `F-05` | Sprint 1 & 2 | `AC-F03-03`, `04`, `AC-F05-05` (Implemented) | `TEST-F03-03`, `04`, `TEST-F05-05` | `server/tests/registrations.test.ts`, `server/tests/f05-cancellation.test.ts` | **PASS** | `main` `ad95bdc` |
| **BR-05 (v2.0)** | `F-03`, `F-05` (`AD-05` partial index; Lab 7 CR: half-open `[startAt, endAt)` overlap prevention, `User→Event` lock ordering) | Sprint 1 & 2 & Lab 7 | `AC-F03-02`, `AC-F05-04`, `AC-F03-08`–`AC-F03-11` (Implemented) | `TEST-F03-02`, `TEST-F05-04`, `TEST-F03-08`–`TEST-F03-11` | `server/tests/registrations.test.ts`, `server/tests/f05-cancellation.test.ts` | **PASS** | `main` `ad95bdc` (PR #47 -> #52) |
| **BR-06** | `F-02`–`F-09` | Sprint 1, 2 & 3 | `AC-F02-07`, `03-07`, `04-04`, `05-06`, `07-04`, `08-05`, `09-03` | `TEST-F02-06`, `03-06`, `04-03`, `05-06`, `07-04`, `08-04`, `09-03` | `server/tests/*.test.ts` | **PASS** (`F-01`–`F-07` on `main`; `F-08`–`F-09` PR #54 CI `48276971398` PASS) | `main` `ad95bdc` / `staging` `1eb3379` |
| **BR-07** | `F-02`–`F-09` | Sprint 1, 2 & 3 | `AC-F02-08`, `03-06`, `04-03`, `05-06`, `07-04`, `08-05`, `08-06`, `09-03` | `TEST-F02-07`, `03-06`, `04-02`, `05-06`, `07-04`, `08-04`, `08-05`, `09-03` | `server/tests/*.test.ts` | **PASS** (`F-01`–`F-07` on `main`; `F-08`–`F-09` PR #54 CI `48276971398` PASS) | `main` `ad95bdc` / `staging` `1eb3379` |
| **NFR-01** | `F-01`, `F-04` (Auth & Seed) | Sprint 1 | `AC-F01-01`, `AC-F04-01`, zero secrets | `TEST-F01-01`, `02`, `TEST-F04-01`, `seed-config.test.ts` | `server/tests/auth.test.ts`, `seed-config.test.ts` (9 tests) + secret scan | **PASS** | `main` `ad95bdc` |
| **NFR-02** | `F-01`–`F-09` (DB Sessions) | Sprint 1, 2 & 3 | `AC-F01-01`–`06` (8h TTL, logout `401`) | `TEST-F01-02`–`06`, `TEST-F05-06`, `TEST-F08-04`, `TEST-F09-03` | `server/tests/auth.test.ts`, `f05`, `f08`, `f09` tests | **PASS** (`F-01`–`F-07` on `main`; `F-08`–`F-09` PR #54 CI `48276971398` PASS) | `main` `ad95bdc` / `staging` `1eb3379` |
| **NFR-03** | `F-03`, `F-05` (`User→Event` & `FOR UPDATE` Lock) | Sprint 1, 2 & Lab 7 | `AC-F03-04`, `AC-F03-10`, `AC-F05-05` | `TEST-F03-04`, `TEST-F03-10`, `TEST-F05-05` | `server/tests/registrations.test.ts`, `f05-cancellation.test.ts` | **PASS** | `main` `ad95bdc` |
| **NFR-04** | `F-01`–`F-09` (PostgreSQL Persistence) | Sprint 1, 2, 3 & Lab 7 | `AC-F01-05`, `02-01`, `03-01`, `05-01`, `06-01`, `07-01`, `08-01` | PostgreSQL integration tests + `prisma migrate deploy` | `server/tests/*.test.ts` (`53` on `main` `ad95bdc`; `61` on `staging` `1eb3379` PR #54 CI `48276971398`) | **PASS** (`main` `ad95bdc` + PR #54 CI; final `main` persistence in Part D) | `main` `ad95bdc` / `staging` `1eb3379` |
| **NFR-05** | `F-04` (Cloud Run Probes) | Sprint 1 | `AC-F04-05`, `06` (`/api/health`, `/api/ready`) | `TEST-F04-04`, `05` + Cloud Run smoke | `server/tests/roster-and-health.test.ts` + Deploy run `46227926567` (`ad95bdc` / `sdb3eb069-00003-8mx`) | **PASS** | `main` `ad95bdc` |

---

## 2. Explicit Scope & Release Status Notes (`staging` `1eb3379` / `main` `ad95bdc`)

1. **Sprint 1, Sprint 2 (`F-01`–`F-07`) & Lab 7 (`CR-BR05-v2.0`):** Released on `main` (`ad95bdc`, PR `#52`, deployed to Cloud Run revision `sdb3eb069-00003-8mx`, Deploy run `46227926567`).
2. **Sprint 3 (`F-08` & `F-09` — `FR-10`, `FR-11`):** Implemented บน `staging` `1eb3379` (PR `#54`, commit `682e1ade`, additive migration `20261130000000_f08_attendance_checkin`, CI `test-and-docker` run `48276971398` PASS: `61` server + `8` client = `69/69`). การยืนยันบน `main` หลัง Final Release PR และการ deploy Cloud Run ฉบับสุดท้ายดูใน **Final PDF Part D**
3. **Lab 7 Maintenance Change (`CR-BR05-v2.0`, 2026-11-29):** `BR-05` updated to `v2.0` (Schedule-Overlap Prevention using half-open `[startAt, endAt)` intervals, `409 SCHEDULE_CONFLICT`, `User→Event` lock ordering, and `scheduleConflict` indicator on `GET /api/events`). Merged via PR `#47` into `staging` (`9a4f282`) and released to `main` via PR `#52` (`ad95bdc`).
