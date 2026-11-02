# Confidential conduct evaluation — review handoff

Implemented on `dpdp-conduct-scoring`, based on `dpdp-minors-final` (`a2cd308`). No push, merge, deployment, live migration, email or live purge was performed.

## Implementation parts

| Part | Result                                                                                                                                                                                         |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C0   | Architecture audit, integration boundaries and baseline in `conduct-status.md`.                                                                                                                |
| C1   | Private settings/rubric/reason/mark/audit schema, server-only mutation RPC and atomic correction.                                                                                              |
| C2   | Configurable rubric validation, detailed/simple/individual scoring, criterion-specific expected-round averaging, six-category simple profile, incident deductions and storage/mock/SQL parity. |
| C3   | Admin-only APIs, private CSV, automatic deadline rules, attendance suggestions and read-only combined preview. Live mock-token authentication bypass closed.                                   |
| C4   | Mobile organiser workspace, six keyboard-accessible tabs, search/QR, corrections and tab-local pending submissions.                                                                            |
| C5   | Notice version bump, consent modal/public privacy wording, matching SQL functions and retention anonymisation.                                                                                 |
| C6   | Calculation, access, SQL, privacy, offline and browser verification; screenshots and owner runbook.                                                                                            |

## Verification results

After the owner-approved rubric implementation: backend suite **210 passed, 0 failed, 0 skipped**; frontend suite **67 passed, 0 failed, 0 skipped**. The focused conduct engine/API/disposable-PostgreSQL suite passed **20/20**. Backend typecheck, frontend `tsc --noEmit`, 36-page Astro build and `git diff --check` passed. Build retains the existing large-chunk warning; no full Astro-specific typecheck is claimed.

New tests comprise 13 engine/storage tests, 10 API/security/report tests, 2 PostgreSQL tests 3 queue tests and 2 public-notice/confidentiality tests. Tests use explicit fixture allocations; those allocations are not installed as production defaults.

| Required coverage                 | Result / evidence                                                                                                                                                                                                                                                                       |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Organiser-only scoring operations | PASS: GET state/preview/CSV and writes reject participant, captain, judge, mentor, volunteer, coordinator and onboarder roles.                                                                                                                                                          |
| Unauthenticated access            | PASS: 401; production mock tokens rejected.                                                                                                                                                                                                                                             |
| Team scoring                      | PASS: approved detailed/simple allocations, missing assessments, category results and item-specific expected-round averaging are validated.                                                                                                                                             |
| Individual recognition            | PASS: approved four-by-five profile; never enters technical ranking.                                                                                                                                                                                                                    |
| Detailed/simple totals            | PASS: detailed 100 and simple 60 caps; Fair play is detailed-only.                                                                                                                                                                                                                      |
| Bonus calculations/caps           | PASS: detailed-only, maximum five configured bonus points.                                                                                                                                                                                                                              |
| Deduction reasons                 | PASS: valid reason code and observation required. Automatic items require an explicit configured reason code.                                                                                                                                                                           |
| Deduction-from-start              | PASS: simple Behaviour starts at 10, deducts exactly 2 per uniquely identified incident, floors at zero and recalculates on void-and-replace.                                                                                                                                           |
| Automatic scoring                 | PASS: submission deadline processing is idempotent, including concurrent mock submissions; attendance remains a reviewed suggestion.                                                                                                                                                    |
| Internal corrections              | PASS: required correction reason, original retained, replacement inserted, invalid correction rolls back.                                                                                                                                                                               |
| Rubric locking                    | PASS: prevents configuration changes and rejects stale revisions. A controlled, allowlisted UUID super-admin may unlock only with a 10–2000 character reason; the prior configuration/revision and reason are written to audit history. Marks freeze criteria, rounds and reason codes. |
| Combined preview                  | PASS: technical × (1 − weight) + normalised conduct × weight; no technical writes.                                                                                                                                                                                                      |
| Equal treatment                   | PASS: same scoring implementation for minor/adult records.                                                                                                                                                                                                                              |
| Public APIs                       | PASS: config/content/leaderboard responses exclude private records.                                                                                                                                                                                                                     |
| Participant responses             | PASS: overview/team/my-team/presentation-results exclude conduct records.                                                                                                                                                                                                               |
| External exports                  | PASS: sponsor directory and college portal/public projections exclude private records; private CSV neutralises formulas and quotes multiline text.                                                                                                                                      |
| Consent version                   | PASS: new sentence/version, full SQL migration replay records v2 and rejects old-version grants.                                                                                                                                                                                        |
| Retention                         | PASS: local SQL redacts linked subjects/observations and audit payloads without deleting score chronology.                                                                                                                                                                              |
| Offline queue                     | PASS: stable-ID deduplication, reload, network-failure retention, acknowledgment removal, expiry and logout clearing.                                                                                                                                                                   |
| Mobile organiser-to-admin flow    | PASS: real Hono routes and mock DatabaseService; offline submission → reload → retry → persisted record → rendered admin total.                                                                                                                                                         |

## Before/after and reproduction

`ui-screens/conduct-before-{390,1280}.png` captures the base branch admin view from a separate checkout. `conduct-after-evaluate-*`, `conduct-after-standings-*` and `conduct-after-history-*` capture the new workspace. `conduct-verification.json` records both viewport results; no page errors or page-level horizontal overflow were observed. Desktop standings and mobile history screenshots were visually inspected. Camera permission/hardware scanning was not exercised.

Run `node scripts/conduct-ui-verify.mjs` with the frontend running at localhost:4321, or set `CONDUCT_UI_URL`. Set `CONDUCT_BEFORE_URL` to a separately served base build for baseline captures. The script routes browser API requests through the real Hono app with isolated in-process mock data; it does not send email or access a linked database. It checks all six panels, offline reload/retry and persisted versus rendered totals. It is not a live Supabase end-to-end test.

Run `pnpm test`, `pnpm --filter vayuthon-v2-backend typecheck`, `pnpm --filter vayuthon-frontend exec tsc --noEmit`, and `pnpm --filter vayuthon-frontend build`. SQL tests use disposable local databases on `/tmp`; `CONDUCT_TEST_PGPORT` can select an isolated server for the schema/correction test.

## Organiser workflow

1. Sign in with the existing `admin` role. Open **Conduct Evaluation**.
2. In **Rubric & rounds**, enter the approved criteria allocations for all profiles, reason codes, preview weight and at least three expected rounds. Custom rounds are supported. Automatic deduction items need a UTC deadline and configured reason code; they apply to the first configured round.
3. Save, review and lock the saved rubric. Marking remains disabled in staging/production until the release owner explicitly enables it. Unlocking is restricted to an allowlisted UUID super-admin, requires a 10–2000 character reason and is recorded in audit history.
4. In **Evaluate**, search by team name/ID/public code, scan a QR code, or paste a team UUID/public code. Choose the team, round, criterion and individual if required. Enter points and an observation; confirm.
5. For deductions, zero means no deduction and is still a recorded assessment. A missing mark stays incomplete. One active mark per subject/item/round prevents accidental double counting; use correction for cumulative changes.
6. With poor connectivity, the UI queues network/server failures locally. Retry manually or reconnect; the same submission ID is reused. Rejected submissions remain pending for review. Sync before closing the browser tab or signing out.
7. Use **Mark history → Correct mark** to void-and-replace with a required explanation. No delete action exists.

## Admin workflow and UI map

| Location                              | Purpose                                                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `/dashboard#admin/conduct` → Evaluate | Team/individual marking, scanner, pending queue, deadline processing and attendance suggestions.                         |
| Team standings                        | Internal detailed/simple totals, completion and category breakdown, conduct/Spirit recommendations and confidential CSV. |
| Recognition                           | Individual totals and complete-assessment recommendations.                                                               |
| Rubric & rounds                       | Allocations, reason codes, custom rounds, trigger deadlines, explicit automatic reason codes, preview weight and lock.   |
| Mark history                          | Active/voided records, correction reasons and configuration/mark audit.                                                  |
| Combined preview                      | Explicit read-only load of final-jury technical scores plus normalised conduct.                                          |
| `/privacy`, shared consent/modal      | Transparent conduct data-use sentence, no internal points or methodology.                                                |

Recommendations are suggestions only; no credential, public award or podium is issued automatically. Spirit recommendations use the configured teamwork, behaviour/respect and fair-play results. Complete detailed assessments are required. Technical scoring, actual judging decisions, podium locks and public rankings were not modified.

## Migrations and confidentiality

New migrations, in timestamp order:

1. `20261102154953_confidential_conduct.sql`
2. `20261102155627_conduct_audit_retention_hardening.sql`
3. `20261102155816_conduct_consent_notice_v2.sql`
4. `20261102160145_conduct_automatic_retry_guards.sql`
5. `20261102161140_conduct_controlled_unlock.sql` (review draft; not applied)
6. `20261102163600_conduct_item_rounds_and_incidents.sql` (review draft; not applied)

Every private conduct table has RLS enabled and no anon/authenticated grants. Only server-side privileged database access can read/write them. HTTP endpoints are mounted after existing admin authorisation and return no-store responses. Formula/allocation explanations come from the authenticated response, not public frontend constants. Private configuration uses its own settings table because public event config reads use `select('*')`.

See `conduct-migration-inventory.md` for all 53 unique migration filenames across eight local DPDP branches and `conduct-migration-reconciliation.md` for the hash-level conflict report and safe staging sequence. Linked inspection was attempted first and failed with account permissions (403), so remote applied state is unknown. No 403 restriction was bypassed and remote branch refs were not fetched.

## Privacy, retention and review decisions

- Notice is `v2-2026-11-conduct`. The required sentence appears in shared consent and the active modal. `/privacy` has a `TODO: legal review` comment on the conduct paragraph. Public notices disclose conduct data use without scores or formulas.
- No old consent is rewritten as new consent. Existing current-version gates mean affected users may need to confirm the updated notice; the owner must plan this rollout.
- `purge-conduct-data.sql` is an owner-run dry-run/redaction script for expired minor/under-13-linked team and individual records. It preserves anonymous chronology and points, removes subject links/observations/actor details, and redacts original audit payloads. Run it before `purge-minor-data.sql`.
- Adult and minor/under-13 retention requirements are separated in `conduct-retention-legal-review.md`. Adult duration, lawful-retention exceptions and final notice wording need owner/legal review. Purge is not scheduled or executed automatically. No age-based scoring or scoring visibility exists.
- Pending submissions are tab-local session storage, scoped by organiser/event, with 12-hour expiry and removal on established logout paths. No auth token is persisted with a submission. Only use trusted organiser devices.
- `conduct-rubric-configuration.md` records the owner-supplied original allocations: detailed 100, detailed-only bonus 5, individual 20 and simple 60. Owner-approved implementation now supports a six-category simple profile, item-specific expected rounds (one by default), and two-point Behaviour incident deductions. Production remains disabled until configuration review, lock and separate release approval.
- Submission rules are applied by the organiser's **Apply submission deadline rules** action; there is no unattended cron job. The documented process and idempotency controls are in `conduct-automatic-deadline-runbook.md`. Opening attendance is a check-in timestamp suggestion that requires organiser confirmation.
- Rubric unlock is not available to ordinary admins. It requires an allowlisted super-admin account, mandatory reason and audit entry; recorded marks still freeze criteria, rounds and reason codes. Offline marks rejected because of configuration/conflict remain queued; organisers can inspect the record and correct through history rather than bypass server validation.
- No real camera or production Supabase/browser session was tested. Local PostgreSQL full migration replay and SQL access/correction/notice tests passed.

## Owner-only release instructions — after review

1. Review this branch, `conduct-rubric-configuration.md`, `conduct-retention-legal-review.md` and `conduct-migration-reconciliation.md`, including the owner-approved six-category simple scoring, criterion-specific rounds and two-point behavioural deductions. Reconcile all DPDP prerequisites and the conflicting historical migration variant. Do not merge or deploy as part of this task.
2. With an authorised Supabase account, run `supabase migration list --linked` and compare its output with the timestamp inventory. Resolve missing/extra history before any application. Never share secrets in chat or command output.
3. Back up the target database. Rehearse the complete ordered migration chain against a disposable staging database, including current consent, guardian approval, private-role denial and correction tests.
4. After separately authorising release, manually apply only reviewed pending migrations in timestamp order. This task has not done so. Deploy the matching backend and frontend together because the notice bump changes both service and SQL version checks.
5. Configure the reviewed rubric using an actual organiser account; verify rejection with participant and other staff accounts, then review and lock it. Verify API persistence and rendered admin totals on a real mobile device. Test camera scanning with the event's actual QR payload format.
6. Plan updated consent communication and owner-approved retention schedules. Review dry-run counts before running either purge script. Keep internal exports on authorised organiser devices.

Work stops here for owner review.
