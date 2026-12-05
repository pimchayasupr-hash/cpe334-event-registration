# Final Project Delivery — Part D Draft: Final QA, Deployment & Product Definition of Done

- **Course:** CPE 334 Introduction to Software Engineering in the Age of AI Agents (Semester 1/2026)
- **Due Date:** 13 December 2026
- **Team:** ยอดนักบิด (`67070505223` Pimchaya Suprateravarnit, `67070505228` Suphattra Kongsiriphat)
- **Target Main Release Commit:** *(To be filled after Sprint 3 PR `#54` + Final Release PR merge to `main`)*
- **Deployed Cloud Run Revision & URL:** `https://sdb3eb069-4d7hbszvwq-as.a.run.app` (Revision: *(To be filled after final deploy)*)

---

## D.1 Final Automated Build, Regression & Integration Suite Summary

*(To be re-verified on the final `main` commit and CI `Deploy demo` run; pre-merge Sprint 3 branch `feat/sprint3-f08-f09-attendance` commit `5e55b23` results below):*

| Suite / Check | Scope Covered | Command | Passed | Failed | Skipped | Status |
|---|---|---|---:|---:|---:|---|
| `tests/auth.test.ts` | `F-01` Auth, `bcrypt`, 8h DB session, logout `401` | `npm test` (`server/`) | 7 | 0 | 0 | PASS |
| `tests/events.test.ts` | `F-02` Draft/publish, bounds `1..500`, capacity monotonicity, ownership | `npm test` (`server/`) | 6 | 0 | 0 | PASS |
| `tests/registrations.test.ts` | `F-03` + `BR-05 v2.0` schedule-overlap, `User -> Event` lock, 5-way concurrency | `npm test` (`server/`) | 10 | 0 | 0 | PASS |
| `tests/roster-and-health.test.ts` | `F-04` Owner-only roster, `/api/health`, `/api/ready` (`503` on DB down) | `npm test` (`server/`) | 5 | 0 | 0 | PASS |
| `tests/seed-config.test.ts` | `NFR-01` Env-driven seed credential resolution | `npm test` (`server/`) | 9 | 0 | 0 | PASS |
| `tests/f05-cancellation.test.ts` | `F-05` Cancellation, seat release, `AD-05` re-registration | `npm test` (`server/`) | 6 | 0 | 0 | PASS |
| `tests/f06-deadline.test.ts` | `F-06` Registration deadline enforcement | `npm test` (`server/`) | 5 | 0 | 0 | PASS |
| `tests/f07-event-edit-close-filter.test.ts` | `F-07` Event edit, close (`CLOSED`), search/filter | `npm test` (`server/`) | 5 | 0 | 0 | PASS |
| `tests/f08-attendance-checkin.test.ts` | `F-08` Check-in (`PRESENT`/`ABSENT`), toggle, `400`/`403`/`404`/`409` | `npm test` (`server/`) | 5 | 0 | 0 | PASS |
| `tests/f09-attendance-summary.test.ts` | `F-09` Attendance summary, `UNMARKED`/`CANCELLED` rules, `attendanceRate` | `npm test` (`server/`) | 3 | 0 | 0 | PASS |
| `client` (`demoLogin.test.ts`, `App.test.tsx`) | Client API methods (`F-01`–`F-09`) & demo credential helper | `npm test` (`client/`) | 8 | 0 | 0 | PASS |
| TypeScript & Production Builds | `server` `tsc` + `client` `tsc && vite build` + Docker build | `npm run build` | — | — | — | PASS |

- **Total Automated Tests:** **61/61** Backend + **8/8** Frontend = **69/69 passed** (`0` failed, `0` skipped).

---

## D.2 Independent UAT & Re-Test Records

- **Lab 6 Independent UAT (Partner Team: `พวกพี่ชอบบิด`):**
  - Sprint 1 baseline (`e6aad26` / `sdb3eb069-00002-mct`) and persistence re-test (`sdb3eb069-00003-8mx`) recorded **Accepted** across `UAT-01`–`UAT-06` with `0` incoming defects.
  - Controlled Defect Exercise status / final post-Sprint 3 independent re-test on the final `main` revision: *(To be executed and recorded during 6–7 Dec 2026 QA window)*.

---

## D.3 Final Defect Status, Technical Debt & Known Limitations

### Defect Status
- **Open Critical / Major Defects:** `0`
- **Resolved Defects:** Transient merge-conflict syntax issue in `0ad867c` (Lab 7 `events.routes.ts`) resolved in `ecc6e0c`.

### Technical Debt Register
| Debt Item | Impact | Priority | Disposition / Action |
|---|---|---|---|
| Browser E2E automation (Playwright/Cypress) for `BR-05 v2.0` badge and `F-08`/`F-09` roster UI | UI workflows rely on Vitest API-client unit tests + manual/Puppeteer live verification rather than full headless browser E2E in CI. | Medium | Keep Vitest integration + live smoke/UI verification for Final Delivery; add Playwright E2E post-course if extended. |
| In-memory `scheduleConflict` scan per `GET /api/events` call | `O(E × R)` loop in JS per participant catalog fetch; fast for faculty scale (`≤ 500` seats), not indexed SQL interval join. | Low | Accepted for university workshop scale. |

### Known Limitations
1. Single-role user model (`ORGANIZER` or `PARTICIPANT`, no multi-role switching or self-registration) per Sprint 1 exclusion `1.3`.
2. External email/SMS notifications and waitlists are explicitly excluded per SRS `1.3`.

---

## D.4 Deployment Pipeline, Persistence Before/After & Reproducible Setup

- **CI/CD Pipeline:** `.github/workflows/ci-docker.yml` + `.github/workflows/deploy.yml` (WIF keyless GCP auth, Artifact Registry image push, Cloud Run Job `sdb3eb069-migrate` running `npx prisma migrate deploy`, Cloud Run service deploy, and `deploy/smoke_test.py`).
- **Post-Deployment Smoke & Persistence Verification (6–7 Dec 2026):**
  - [ ] Capture `Deploy demo` green run ID, Cloud Run revision name, and `Smoke test public URL` output.
  - [ ] Capture `GET /api/health` (`200 OK`) and `GET /api/ready` (`200 OK`, `database: connected`).
  - [ ] Capture **Persistence Before Redeploy** (create/publish event, register participant, mark `F-08` `PRESENT`, verify `F-09` summary).
  - [ ] Capture **Persistence After Redeploy / Revision Recycle** (reload live app and verify registration, `attendanceStatus: PRESENT`, and `attendanceRate` persist in Cloud SQL `sdb3eb069-pg`).

---

## D.5 Product Definition of Done (DoD) Review

| DoD Criterion | Status | Supporting Evidence |
|---|---|---|
| All baseline requirements (`FR-01`–`FR-11`, `BR-01`–`BR-07`, `NFR-01`–`NFR-05`) & `BR-05 v2.0` implemented | **Complete (Pending `main` merge)** | PRs `#18`–`#52` + Sprint 3 PR `#54` |
| Pre-implementation contracts (`SRS`, `System SDS`, `F-01`–`F-09`) & TDD RED/GREEN evidence | **Complete** | `docs/sprints/sprint-1..3/`, `docs/evidence/f-05..f-09-*.txt`, `docs/labs/lab07/` |
| Automated regression suite passing with zero skipped/weakened tests | **69/69 Passing** | `npm test` (`server` 61 + `client` 8) + CI `test-and-docker` |
| Teammate PR review & branch protection enforced | **In Progress** | PR `#54` awaiting review; all earlier PRs reviewed & merged |
| Production Cloud Run deployment & durable Cloud SQL persistence verified | **Pending Final Release** | Scheduled for 6–7 Dec 2026 release window |
