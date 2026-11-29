# Requirements-to-Feature-to-Test Traceability Matrix (Current Baseline)

- **Course:** CPE 334 Introduction to Software Engineering in the Age of AI Agents (Semester 1/2026)
- **Theme:** Theme 3 — Event Registration and Attendance System (Faculty Workshops & Seminars)
- **Baseline Commit (`staging`):** `063d9e5` (PR #49; Sprint 1 `F-01`–`F-04` + Sprint 2 `F-05`–`F-07` + Lab 7 `BR-05 v2.0` complete)
- **Truthfulness Rule:** Every planned item below explicitly separates **implemented & verified** behavior (`PASS` on observed test output) from **contract-only / not yet implemented** items (`NOT IMPLEMENTED / NOT RUN`).

---

## 1. Unified Traceability Matrix (`FR`, `BR`, `NFR`)

| Requirement | Feature / Owner | Sprint | AC / NFR Check | Planned Tests | Actual Test File / Measurement | Result | Version |
|---|---|---|---|---|---|---|---|
| **FR-01** | `F-01` (Pimchaya & Suphattra) | Sprint 1 | `AC-F01-01`–`07` (Implemented) | `TEST-F01-01`–`08` | `server/tests/auth.test.ts` (7 tests) | **PASS** (`7/7`) | `e6aad26` / `ae56db0` |
| **FR-02** | `F-02` (Pimchaya & Suphattra) | Sprint 1 | `AC-F02-01`–`04`, `06` (Implemented) | `TEST-F02-01`–`03`, `05`, `08` | `server/tests/events.test.ts` (6 tests), `client/src/App.test.tsx` | **PASS** (`6/6`) | `e6aad26` / `ae56db0` |
| **FR-03** | `F-02` (Pimchaya & Suphattra) | Sprint 1 | `AC-F02-03`, `05` (Implemented) | `TEST-F02-02`, `04`, `08` | `server/tests/events.test.ts` | **PASS** | `e6aad26` / `ae56db0` |
| **FR-04** | `F-03` (Pimchaya & Suphattra) | Sprint 1 | `AC-F03-01` (Implemented) | `TEST-F03-01`, `07` | `server/tests/registrations.test.ts` (10 tests incl. `BR-05 v2.0`) | **PASS** (`10/10`) | `e6aad26` / `9a4f282` |
| **FR-05** | `F-03`, `F-05` (Pimchaya) | Sprint 1 & 2 | `AC-F03-06`, `AC-F05-07` (Implemented) | `TEST-F03-01`, `06`, `TEST-F05-01` | `server/tests/registrations.test.ts`, `server/tests/f05-cancellation.test.ts` | **PASS** | `ae56db0` |
| **FR-06** | `F-04` (Pimchaya & Suphattra) | Sprint 1 | `AC-F04-01`, `02` (Implemented) | `TEST-F04-01`, `06` | `server/tests/roster-and-health.test.ts` (5 tests) | **PASS** (`5/5`) | `e6aad26` / `ae56db0` |
| **FR-07** | `F-05` (Pimchaya, reviewed by Suphattra) | Sprint 2 | `AC-F05-01`–`07` (Implemented) | `TEST-F05-01`–`07` | `server/tests/f05-cancellation.test.ts` (6 tests), `client/src/App.test.tsx` (`TEST-F05-07`) | **PASS** (`7/7`) | `ae56db0` (PR #45) |
| **FR-08** | `F-06` (Pimchaya, reviewed by Suphattra) | Sprint 2 | `AC-F06-01`–`06` (Implemented) | `TEST-F06-01`–`05` | `server/tests/f06-deadline.test.ts` (5 tests) | **PASS** (`5/5`) | `ae56db0` (PR #45) |
| **FR-09** | `F-07` (Pimchaya, reviewed by Suphattra) | Sprint 2 | `AC-F07-01`–`06` (Implemented) | `TEST-F07-01`–`06` | `server/tests/f07-event-edit-close-filter.test.ts` (5 tests), `client/src/App.test.tsx` (`TEST-F07-06`) | **PASS** (`6/6`) | `6eecb57` (PR #51) |
| **FR-10** | `F-08` (Pimchaya, reviewed by Suphattra) | Sprint 3 | `AC-F08-01`–`06` (**Not Implemented** — Contract Only) | `TEST-F08-01`–`05` | Not yet created (`docs/sprints/sprint-3/f-08-attendance-checkin.md`) | **NOT RUN (Contract Only)** | Planned (Sprint 3) |
| **FR-11** | `F-09` (Pimchaya, reviewed by Suphattra) | Sprint 3 | `AC-F09-01`–`04` (**Not Implemented** — Contract Only) | `TEST-F09-01`–`03` | Not yet created (`docs/sprints/sprint-3/f-09-attendance-summary.md`) | **NOT RUN (Contract Only)** | Planned (Sprint 3) |
| **BR-01** | `F-02`, `F-07` | Sprint 1 & 2 | `AC-F02-01`, `02`, `06`, `AC-F07-02` (Implemented) | `TEST-F02-01`, `03`, `05`, `TEST-F07-02` | `server/tests/events.test.ts`, `f07-event-edit-close-filter.test.ts` | **PASS** | `6eecb57` |
| **BR-02** | `F-02`, `F-06`, `F-07` | Sprint 1 & 2 | `AC-F02-02`–`04`, `AC-F06-02`–`03`, `AC-F07-02` (Implemented) | `TEST-F02-01`–`03`, `TEST-F06-01`–`02`, `TEST-F07-02` | `server/tests/events.test.ts`, `f06-deadline.test.ts`, `f07-event-edit-close-filter.test.ts` | **PASS** | `6eecb57` |
| **BR-03** | `F-02`, `F-03`, `F-07` | Sprint 1 & 2 | `AC-F02-05`, `AC-F03-05`, `AC-F07-03`, `06` (Implemented) | `TEST-F02-04`, `TEST-F03-05`, `TEST-F07-03`, `05` | `server/tests/events.test.ts`, `registrations.test.ts`, `f07-event-edit-close-filter.test.ts` | **PASS** | `6eecb57` |
| **BR-04** | `F-03`, `F-05` | Sprint 1 & 2 | `AC-F03-03`, `04`, `AC-F05-05` (Implemented) | `TEST-F03-03`, `04`, `TEST-F05-05` | `server/tests/registrations.test.ts`, `server/tests/f05-cancellation.test.ts` | **PASS** | `ae56db0` |
| **BR-05 (v2.0)** | `F-03`, `F-05` (`AD-05` partial index; Lab 7 CR: half-open `[startAt, endAt)` overlap prevention, `User→Event` lock ordering) | Sprint 1 & 2 & Lab 7 | `AC-F03-02`, `AC-F05-04`, `AC-F03-08`–`AC-F03-11` (Implemented) | `TEST-F03-02`, `TEST-F05-04`, `TEST-F03-08`–`TEST-F03-11` | `server/tests/registrations.test.ts`, `server/tests/f05-cancellation.test.ts` | **PASS** | `ae56db0` / `9a4f282` (Lab 7) |
| **BR-06** | `F-02`–`F-07` (planned `F-08`–`F-09`) | Sprint 1 & 2 | `AC-F02-07`, `AC-F03-07`, `AC-F04-04`, `AC-F05-06`, `AC-F07-04` | `TEST-F02-06`, `03-06`, `04-03`, `05-06`, `07-04` | `server/tests/*.test.ts` | **PASS** (`F-01`–`F-07`) | `6eecb57` |
| **BR-07** | `F-02`–`F-07` (planned `F-08`–`F-09`) | Sprint 1 & 2 | `AC-F02-08`, `AC-F03-06`, `AC-F04-03`, `AC-F05-06`, `AC-F07-04` | `TEST-F02-07`, `03-06`, `04-02`, `05-06`, `07-04` | `server/tests/*.test.ts` | **PASS** (`F-01`–`F-07`) | `6eecb57` |
| **NFR-01** | `F-01`, `F-04` (Auth & Seed) | Sprint 1 | `AC-F01-01`, `AC-F04-01`, zero secrets | `TEST-F01-01`, `02`, `TEST-F04-01`, `seed-config.test.ts` | `server/tests/auth.test.ts`, `seed-config.test.ts` (9 tests) + `grep` | **PASS** | `e6aad26` / `ae56db0` |
| **NFR-02** | `F-01`–`F-07` (DB Sessions) | Sprint 1 & 2 | `AC-F01-01`–`06` (8h TTL, logout `401`) | `TEST-F01-02`–`06`, `TEST-F05-06` | `server/tests/auth.test.ts`, `f05-cancellation.test.ts` | **PASS** | `ae56db0` |
| **NFR-03** | `F-03`, `F-05` (`User→Event` & `FOR UPDATE` Lock) | Sprint 1, 2 & Lab 7 | `AC-F03-04`, `AC-F03-10`, `AC-F05-05` | `TEST-F03-04`, `TEST-F03-10`, `TEST-F05-05` | `server/tests/registrations.test.ts`, `f05-cancellation.test.ts` | **PASS** | `9a4f282` |
| **NFR-04** | `F-01`–`F-07` (PostgreSQL Persistence) | Sprint 1, 2 & Lab 7 | `AC-F01-05`, `02-01`, `03-01`, `05-01`, `06-01`, `07-01` | PostgreSQL integration tests + `prisma migrate deploy` | `server/tests/*.test.ts` (53 tests) + local PG16 migration check | **PASS** | `063d9e5` |
| **NFR-05** | `F-04` (Cloud Run Probes) | Sprint 1 | `AC-F04-05`, `06` (`/api/health`, `/api/ready`) | `TEST-F04-04`, `05` + Lab 5 Cloud Run smoke | `server/tests/roster-and-health.test.ts` + Deploy run `45018492877` | **PASS** | `e6aad26` |

---

## 2. Explicit Coverage Gaps & Unimplemented Scope (`staging` `063d9e5`)

1. **`F-08` & `F-09` (Sprint 3 — `FR-10`, `FR-11`):** Contracts and STS are complete (`docs/sprints/sprint-3/f-08-attendance-checkin.md`, `f-09-attendance-summary.md`), but check-in (`AttendanceStatus`) and attendance summary endpoints/UI are **not yet implemented or tested** (scheduled before Final Delivery on 13 Dec 2026).
2. **Production Deployment of Sprint 2 (`F-05`, `F-06`, `F-07`):** Verified on `staging` (`063d9e5`) against local PostgreSQL 16 (`53` server + `7` client tests); **`main` (`e6aad26`) has not yet been updated via a Release PR** because Lab 6 partner UAT targets `e6aad26`.
3. **Lab 7 Maintenance Change (`CR-BR05-v2.0`, 2026-11-29):** `BR-05` updated to `v2.0` (Schedule-Overlap Prevention using half-open `[startAt, endAt)` intervals, `409 SCHEDULE_CONFLICT`, `User→Event` lock ordering, and `scheduleConflict` indicator on `GET /api/events`). Added `AC-F03-08`–`AC-F03-11` and `TEST-F03-08`–`TEST-F03-11`; no Prisma schema migration required (see `docs/labs/lab07/impact-analysis.md`). Merged via PR #47 into `staging` (`9a4f282`).
