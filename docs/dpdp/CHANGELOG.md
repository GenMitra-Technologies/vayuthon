# DPDP implementation changelog

Repository-only implementation. No live migration, token rotation, deployment, push or email performed.

## Conduct review fixes — owner-approved implementation pending final review

- Final staging-validation regression audit: hardened the unapplied item-rounds/incidents migration for safe local replay (`IF NOT EXISTS` guards), restored direct tests for mark bounds/subject validation, stable-ID conflicts and concurrent automatic idempotency, and documented the 219-to-210 preliminary-count reconciliation. No historical migration was edited and no linked/live migration was applied.
- Final verification is recorded in `conduct-handoff.md`: frontend 67/67, backend 211/211, focused conduct 21/21, backend typecheck and diff check passed. It covers migration ordering/RLS/grants/rollback considerations, detailed/simple/individual item-specific rounds, incident correction/void re-scoring, confidentiality boundaries and the two-part fail-closed release gate. No deployment, push or merge occurred.

- Owner-approved rubric correction implemented: six-category simple scoring, criterion-specific `rounds_expected` defaulting to one, and logged simple-Behaviour incidents that deduct exactly two points with unique incident references, reasons and observations. Added unapplied forward migration `20261102163600_conduct_item_rounds_and_incidents.sql` and mock/SQL parity tests.
- Corrected the rubric register from the owner-supplied original allocation table: detailed 100, detailed bonus 5, individual recognition four × 5, and simple six × 10. The prior statement that allocations were unavailable was incorrect.
- The prior documented conflicts are now resolved by owner approval. Production scoring remains disabled until the corrected rubric is reviewed, locked and separately enabled.
- Verification for the owner-approved implementation: `pnpm test` passed (frontend 67, backend 210; zero failures/skips), backend/frontend TypeScript checks passed, frontend Astro build passed with 36 pages, and the focused conduct engine/API/disposable-PostgreSQL suite passed 20/20. No live migration, deployment, push or merge occurred.
- Production/staging conduct scoring is fail-closed unless the server environment explicitly sets `CONDUCT_SCORING_ENABLED=true`; a configured, locked rubric remains separately required.
- Added `20261102161140_conduct_controlled_unlock.sql` as an unapplied forward migration. The admin role is the project's highest administrator tier and can unlock only with a 10–2000 character reason; the trigger records the prior configuration/revision and reason in immutable conduct audit history. Recorded marks freeze criteria, rounds and reason codes.
- Added review documents: `conduct-rubric-configuration.md`, `conduct-automatic-deadline-runbook.md`, `conduct-retention-legal-review.md` and `conduct-migration-reconciliation.md`.
- The reconciliation report covers all eight local DPDP branches and the two SHA-256 variants of `20261101150206_dpdp_privacy_leaks.sql`; linked state remains unknown after the existing 403 and was not retried/bypassed.
- Added affected engine, API and disposable-PostgreSQL assertions for the release gate, controlled unlock/audit, criterion freeze, deadline blocking and public/sponsor/college exclusion.
- Earlier review-fix verification passed with backend 219 tests; the owner-approved implementation supersedes that count above. The existing Vite large-chunk warning remains. No deployment or migration application occurred.

## Part 1 verification

- Frontend direct Supabase scan: `rg -n 'createClient|supabase-js|ANON_KEY' frontend/src` found no client/API use. Supabase references in email-preview are dashboard links and template paths only.
- `pnpm --filter vayuthon-v2-backend typecheck`: passed.
- `pnpm --filter vayuthon-frontend exec tsc --noEmit`: passed.
- `pnpm --filter vayuthon-frontend build`: passed, 33 pages.
- `pnpm test`: frontend 54 passed; backend 152 passed, 4 database integration tests skipped without their opt-in local database configuration.
- `pnpm --filter vayuthon-v2-backend run lint` and frontend equivalent: no lint scripts exist. Prettier checks on new TS/TSX/test files and `git diff --check` passed; this is not a full lint pass.
- `astro check` unavailable: missing checker; attempted checker installation exposed a missing optional native dependency. Tooling manifest changes were reverted. TypeScript and actual Astro build were used instead.
- No browser/E2E execution or SQL execution yet.

## P1-1: Public college allowlists

- Files and functions: backend/src/services/public-data.ts: publicCollege; backend/src/services/supabase.ts: getColleges, getLeaderboardCollegeDetail, getLeaderboardRankings, getPartnerWallColleges, getAwards; backend/src/services/leaderboard-service.ts: computeRankings; backend/src/routes/colleges.ts: search and creation handlers.
- Before → after: Public detail previously returned the full college record, including portal credentials. Responses now use explicit projections; non-consented logos are suppressed on search, rankings, spotlight, awards and partner wall.
- Why: Prevent contact and portal credential disclosure.
- New migration: `20261101150206_dpdp_privacy_leaks.sql` (shared Part 1 migration).
- How to verify: Open `/leaderboard`, college detail, `/awards`, `/partner-colleges`; inspect network responses: no coordinator/principal fields or access token; logo null without consent.
- WHERE IT SHOWS UP: /leaderboard college modal; /partner-colleges wall and application; /awards cards.
- Rollback: Revert code only with public endpoints disabled; never restore leaked portal tokens.

## P1-2: Private credential ledger, minimal verification

- Files and functions: backend/src/services/supabase.ts: getVerifiableCredentialById; backend/src/services/public-data.ts: publicCredential; frontend/src/pages/verify.astro: verifyCert.
- Before → after: Anyone could read credential emails and metadata. Worker lookup by one ID/hash now returns only recipient_name, award_title, role, track, edition_slug, issued_at and valid; direct ledger reads are revoked.
- Why: Prevent certificate verification becoming a contact directory.
- New migration: `20261101150206_dpdp_privacy_leaks.sql` (shared Part 1 migration).
- How to verify: Open `/verify?id=KNOWN_ID`; inspect response: exactly seven safe credential fields, valid=true, no recipient_email, hash or metadata. Invalid ID returns not found.
- WHERE IT SHOWS UP: /verify certificate and downloadable badge.
- Rollback: Reverting UI requires matching API version; keep ledger grants revoked.

## P1-3: Worker-only database access

- Files and functions: supabase/migrations/20261101150206_dpdp_privacy_leaks.sql.
- Before → after: Seven tables lacked RLS setup. All seven enable RLS and revoke public client privileges; service_role retains Worker access with no direct-public policy.
- Why: Close direct database paths around API authorization.
- New migration: `20261101150206_dpdp_privacy_leaks.sql` (shared Part 1 migration).
- How to verify: After owner applies migration, inspect pg_tables.rowsecurity and has_table_privilege for anon/authenticated on all seven tables: RLS true, client privileges false.
- WHERE IT SHOWS UP: no UI change.
- Rollback: Keep revocations; roll forward with a narrow policy if a verified client use is later introduced.

## P1-4: Authenticate optional leaderboard admin

- Files and functions: backend/src/middleware/auth.ts: isAuthenticatedAdmin; backend/src/routes/leaderboard.ts: both read handlers; backend/test/dpdp-privacy.test.mjs.
- Before → after: Long arbitrary Bearer strings previously unlocked admin behavior. Optional privilege now uses requireAuth([admin]), including ADMIN_API_TOKEN; responses are private/no-store and vary by Authorization.
- Why: Prevent unauthorized rank restriction bypass.
- New migration: `20261101150206_dpdp_privacy_leaks.sql` (shared Part 1 migration).
- How to verify: Run `node --test backend/test/dpdp-privacy.test.mjs`; random long token retains public limit 10; real admin token permits 100.
- WHERE IT SHOWS UP: /leaderboard public and administrator views.
- Rollback: Keep authenticated privilege detection on rollback.

## P1-5: Review institutional contact changes

- Files and functions: backend/src/services/supabase.ts: onboardPartnerCollege, listCollegeContactRequests, reviewCollegeContactRequest; backend/src/routes/admin.ts: college-contact-requests handlers; frontend/src/components/dashboard/sidebar/admin/AdminCollegeRequests.tsx; frontend/src/components/dashboard/sidebar/AdminPanel.tsx; frontend/src/components/college/PartnerOnboardingForm.tsx.
- Before → after: Public applications could overwrite existing contacts immediately. Existing-college submissions now create pending requests; administrators approve/reject once, with database row locking, while new colleges are pending. Application success never distributes a portal token.
- Why: Prevent unauthenticated institutional identity takeover.
- New migration: `20261101150206_dpdp_privacy_leaks.sql` (shared Part 1 migration).
- How to verify: Submit `/partner-colleges` for an existing college; old contacts remain. In dashboard Admin > leaderboard, inspect proposed fields and approve/reject; approval applies proposed contacts once. New college stays pending until existing admin approval workflow.
- WHERE IT SHOWS UP: /partner-colleges application success; /dashboard Admin > leaderboard request section.
- Rollback: Pending requests can be retained; revert only with public onboarding disabled. Rejected requests do not mutate colleges.

## P1-6: Keep portal credentials out of API URLs and logs

- Files and functions: backend/src/routes/colleges.ts: portal handlers; frontend/src/components/college/CollegePrivatePortal.tsx: loadPortal/status; frontend/src/components/dashboard/sidebar/admin/AdminLeaderboardPanel.tsx: copy portal link; backend/src/index.ts: logging/CORS; backend/wrangler.jsonc; docs/dpdp/rotate-college-portal-tokens.sql.
- Before → after: Portal APIs previously embedded the token in paths. API token moves to X-College-Token, new copied links use #token, and old ?token links are accepted then cleared from browser history; logs contain route templates only, queries are redacted, automatic invocation logs/traces are disabled to avoid raw path capture.
- Why: Prevent bearer credentials from entering request logs.
- New migration: `20261101150206_dpdp_privacy_leaks.sql` (shared Part 1 migration).
- How to verify: Copy a portal link from Admin College Partnerships and open it; API URL is `/api/colleges/portal` with X-College-Token header, response no-store. PATCH `/api/colleges/portal/status` uses same header. Old token-path API returns 404.
- WHERE IT SHOWS UP: /college-portal; /dashboard College Partnerships copy link.
- Rollback: Old API clients must update together; do not re-enable raw URL traces. Token rotation is irreversible; resend replacements.

## Portal link rotation inventory

Owner-only `docs/dpdp/rotate-college-portal-tokens.sql` regenerates ALL college tokens. Do not execute before deploying the closed public projections. Retrieve replacement tokens in authenticated Admin > College Partnerships and resend links manually to verified coordinators; no email integration exists.

- Link builder: `frontend/src/components/dashboard/sidebar/admin/AdminLeaderboardPanel.tsx`, Copy portal link, now `/college-portal#token=…`.
- Removed unsafe builder: `frontend/src/components/college/PartnerOnboardingForm.tsx` previously displayed/copied/opened a returned portal token immediately after public application. It now shows review status only.
- Link consumer: `frontend/src/components/college/CollegePrivatePortal.tsx`, accepts fragment and legacy query token, clears URL, sends header.
- Public navigation links in Layout point to `/college-portal` without credentials.

## Open questions / decisions

- Historical portal query URLs may already exist in Pages/CDN logs. Code cannot erase historical provider logs; owner should review retention and purge options.
- Automatic Worker traces are disabled because query redaction alone cannot redact secret path segments. Sanitized application logs remain enabled.
- Static frontend and Worker must be released together; legacy token-path API intentionally fails closed.

## Part 2 verification

- `pnpm test` with local-socket permission: frontend 54 passed; backend 160 passed, zero skipped. Disposable local PostgreSQL tests include the new ledger migration, privilege checks, legacy import, current view and transaction rollback. No linked/live database was used.
- Backend `typecheck`, frontend `tsc --noEmit`, and Astro build passed.
- Neither package defines a lint script. Prettier on new shared/privacy/service/test files and `git diff --check` passed.
- No browser/E2E verification claimed.

## P2-1: Append-only purpose ledger

- Files and functions: supabase/migrations/20261101150503_dpdp_consent_events.sql: consent_events, current_consent, record_consent_events.
- Before → after: Consent was a mutable boolean without history. An indexed event ledger and security-invoker latest-state view now retain purpose, notice, method, identity and evidence; client privileges are revoked and service_role has no ledger UPDATE/DELETE grant.
- Why: Preserve auditable affirmative choices.
- New migration: `20261101150503_dpdp_consent_events.sql`.
- How to verify: Run `node --test backend/test/dpdp-db.test.mjs` with local PostgreSQL; permissions and latest view assertions pass.
- WHERE IT SHOWS UP: no UI change.
- Rollback: Retain ledger for audit; disable consent mutations/exports before reverting code. Do not drop history.

## P2-2: Server-authored consent evidence

- Files and functions: backend/src/services/consent.ts: ConsentService, consentEvidence, consentEvents, currentConsent; backend/src/services/supabase.ts: recordConsentEvents, getCurrentConsent; backend/src/types/index.ts: consent schemas; backend/src/index.ts: CONSENT_HASH_SALT binding.
- Before → after: No consent evidence service existed. The server assigns v1-2026-11, normalizes email and hashes IP/user agent with CONSENT_HASH_SALT; missing/short salt fails closed. Mock and database paths have the same public methods.
- Why: Prevent client-forged notice versions and raw IP retention.
- New migration: `20261101150503_dpdp_consent_events.sql`.
- How to verify: Run `node --test backend/test/dpdp-consent.test.mjs`; unknown client fields and missing salt are rejected; hashes change with salt.
- WHERE IT SHOWS UP: no UI change.
- Rollback: Preserve the secret value for stable abuse comparisons; changing it resets comparability, not consent validity.

## P2-3: Record signup/captain/profile choices

- Files and functions: backend/src/routes/registrations.ts: registration handler; backend/src/routes/squad.ts: spot-register; backend/src/routes/auth.ts: register/profile handlers.
- Before → after: Signup and team registration relied on legacy booleans. Required event processing and age declarations now validate on the server, captain events apply only to their own email, and explicit profile choices append events.
- Why: Stop a captain from granting sponsor consent for teammates.
- New migration: `20261101150503_dpdp_consent_events.sql`.
- How to verify: On /register omit required choices: submission blocked; API missing required consents returns 400. Complete captain registration: six self_web ledger events for captain only.
- WHERE IT SHOWS UP: /register, /login signup, /dashboard spot registration.
- Rollback: Older clients must update with the Worker; no fallback to legacy booleans.

## P2-4: One shared notice and separate choices

- Files and functions: shared/consent.ts: PURPOSES, CONSENT_LABELS, CONSENT_NOTICE, allChoices; frontend/src/components/privacy/ConsentFields.tsx; frontend/src/components/registration/Step3Review.tsx; frontend/src/components/RegistrationForm.tsx; frontend/src/components/auth/RegisterForm.tsx; frontend/src/components/AuthPortal.tsx.
- Before → after: One broad sharing checkbox covered unrelated opportunities. Forms now share six plain-language labels, independent optional choices, unchecked initial state and privacy link; required event/18+ choices block signup and registration.
- Why: Make consent specific and understandable.
- New migration: `20261101150503_dpdp_consent_events.sql`.
- How to verify: Open fresh signup and registration forms: all boxes unchecked, optional choices independent; under-18 declaration false blocks submission.
- WHERE IT SHOWS UP: /login signup; /register review; /dashboard spot-register review.
- Rollback: Reverting forms requires matching backend schema; retain separate consent history.

## P2-5: Atomic withdrawal and My Privacy

- Files and functions: backend/src/routes/privacy.ts: GET/POST consent; backend/src/services/consent.ts: recordConsentEvents; frontend/src/components/privacy/MyPrivacy.tsx; frontend/src/components/dashboard/sidebar/ProfileWorkspace.tsx.
- Before → after: Profile withdrawal could leave stale participant flags. A single record_consent_events transaction appends events and synchronizes profile/edition participant flags; My Privacy loads current choices and last-changed dates and permits withdrawal.
- Why: Eliminate divergent sharing flags.
- New migration: `20261101150503_dpdp_consent_events.sql`.
- How to verify: Sign in, open Profile > My Privacy, clear opportunity purposes and save. GET /api/privacy/consent shows false and new timestamps; both compatibility flags false; export omits person. Local SQL test injects invalid second event and verifies no partial write.
- WHERE IT SHOWS UP: /dashboard Profile > My Privacy.
- Rollback: Do not restore the separate best-effort consent synchronization path.

## P2-6: Current-edition purpose-filtered export

- Files and functions: backend/src/services/supabase.ts: exportSponsorTalentDirectory; backend/src/types/index.ts: AddParticipantInputSchema, UpdateParticipantInputSchema.
- Before → after: Exporter trusted flags and fetched opted-in profiles globally. It now selects edition participants and current consent, requires event/age plus career or study permission, fetches only those profile emails and suppresses study aspirations without study consent; roster sharing inputs are removed.
- Why: Limit disclosure to current subjects and purposes.
- New migration: `20261101150503_dpdp_consent_events.sql`.
- How to verify: Run `node --test backend/test/dpdp-consent.test.mjs`; current grant includes participant, withdrawal/other edition excludes, raw flags cannot restore eligibility.
- WHERE IT SHOWS UP: /dashboard Admin sponsor talent CSV.
- Rollback: Disable export if reverting; never restore boolean-only filtering.

## P2-7: Legacy means reconfirmation required

- Files and functions: supabase/migrations/20261101150503_dpdp_consent_events.sql: legacy import statements and commented count queries.
- Before → after: Historical true flags were previously treated as permission. Existing true rows import as legacy_import/legacy and compatibility flags reset false; exports reject legacy until current self confirmation.
- Why: Do not manufacture modern consent evidence from historic booleans.
- New migration: `20261101150503_dpdp_consent_events.sql`.
- How to verify: Owner may run commented count queries before migration; after migration current legacy records are visible only through service role and absent from sponsor export.
- WHERE IT SHOWS UP: My Privacy initially shows legacy purposes unchecked.
- Rollback: Keep legacy records and original migration backup; never auto-promote imported rows to current consent.

## Part 2 decisions / open questions

- Event-feedback share-identity behavior remains unchanged as requested. Decide whether to add a separate feedback identity purpose later.
- Under-18 entry is blocked by declaration; no guardian-consent mechanism is invented.
- A captain can register a team without an existing account under the established public registration flow; their own declaration is self-asserted. Team members must confirm independently in Part 3.
- Account/team creation and their first consent batch are separate operations. A consent failure never grants export eligibility, but the account/team may exist; owner may need to recover registration operationally. Flag synchronization and every consent batch are atomic.
- Career-only exports exclude study aspirations. All account-only profiles are excluded until they have a participant record for the selected edition.

## Part 3 verification

- Focused confirmation tests: `node --test backend/test/dpdp-confirmation.test.mjs` passed 8/8, including token replay, five-attempt lockout, expiry, captain/non-captain authorization, desk confirmation, withdrawal and sponsor-export exclusion.
- Final `pnpm test` completed with frontend 54 passed and backend 168 passed, zero skipped. It includes disposable local PostgreSQL migration/permission coverage.
- Backend `typecheck`, frontend `tsc --noEmit`, Astro production build (34 pages), and `git diff --check` passed. Neither package defines a lint script. A Prettier check reports formatting deviations in several pre-existing modified source files and cannot infer an Astro parser for the bracketed route; no bulk reformat was applied in this privacy change.
- No browser/E2E run, linked/live migration, deployment, token rotation, email, or push was performed.

## P3-1: Per-member confirmation state and hashed links

- Files and functions: `supabase/migrations/20261101150928_dpdp_member_confirmation.sql`: participant/team fields and `confirm_participant_consent`; `backend/src/services/confirmation.ts`: `ConfirmationService`.
- Before → after: A team roster had no per-member confirmation state or one-time link. Participants now begin `pending`, store only a SHA-256 link-token hash, expire at the configured event end (or event date plus configured duration), lock after five incorrect last-four-phone attempts, and become `confirmed` only through the atomic RPC.
- Why: A captain must not be able to create affirmative consent for teammates, and raw reusable links must not be retained in the database.
- New migration: `20261101150928_dpdp_member_confirmation.sql`.
- How to verify: Register a 2+ member team and open a non-captain `/confirm/<token>` link. Submit matching last four phone digits and required choices once; repeat submission, expired link, or sixth bad attempt returns a generic invalid/locked result.
- WHERE IT SHOWS UP: Registration success, Dashboard > Team workspace, `/confirm/<token>`, Admin > squads, and onboarding desk.
- Rollback: Do not restore raw tokens. Disable registration/link issuance before reverting API/UI; retain confirmation state and ledger evidence for audit.

## P3-2: Captain link issuance and captain self-confirmation

- Files and functions: `backend/src/routes/registrations.ts`: registration handler; `backend/src/routes/squad.ts`: spot registration; `backend/src/services/confirmation.ts`: `initialize`, `createLink`; `frontend/src/components/privacy/MemberLinks.tsx`.
- Before → after: Registration ended with an undifferentiated roster. The captain's own Part 2 self-web consent confirms their participant record, while every other pending member receives one short-lived replacement-capable link returned only to the captain at registration/spot-registration time.
- Why: Give each teammate an independent confirmation route without giving captains teammate consent controls.
- New migration: `20261101150928_dpdp_member_confirmation.sql`.
- How to verify: In `/register`, create a three-person team with all required captain choices. The result shows two Copy/WhatsApp links; Dashboard > Team workspace shows their pending states and lets only the captain generate a replacement.
- WHERE IT SHOWS UP: `/register` success state; `/dashboard` Team workspace; spot-registration success.
- Rollback: Disable the public registration response before reverting. Previously issued raw links cannot be recovered after replacement; use a newly generated link if service is restored.

## P3-3: Member confirmation page and safe public API

- Files and functions: `frontend/src/pages/confirm/[token].astro`; `frontend/src/components/privacy/MemberConfirmation.tsx`; `frontend/public/_redirects`; `frontend/public/_headers`; `backend/src/routes/member-consent.ts`: `GET/POST /confirm/:token`; `backend/src/middleware/rate-limiter.ts`.
- Before → after: No public member-consent page existed. The page fetches only first name and college, immediately removes the token from browser history, uses no-store/no-referrer headers, asks for last four phone digits plus independent choices, and exposes generic invalid/expired/used outcomes.
- Why: Let members affirm their own choices while minimizing link leakage and participant disclosure.
- New migration: none beyond `20261101150928_dpdp_member_confirmation.sql`.
- How to verify: `curl -sS "$API/api/consent/confirm/$TOKEN"` returns only `firstName`, `college`, notice and labels. `curl -X POST "$API/api/consent/confirm/$TOKEN" -H 'content-type: application/json' --data '{"verification":"1234","consents":{"event_processing":true,"age_18_declaration":true,"career_opportunities":false,"study_opportunities":false,"college_sharing":false,"media_updates":false}}'` confirms only with the matching phone suffix.
- WHERE IT SHOWS UP: `/confirm/<token>`; the Pages static fallback serves the app route for `/confirm/*`.
- Rollback: Remove public navigation/issuance first, then remove the static fallback only after outstanding links have expired. Keep no-referrer/no-store headers if any confirmation route remains.

## P3-4: Race-safe confirmation, retry lockout and device signal

- Files and functions: `supabase/migrations/20261101150928_dpdp_member_confirmation.sql`: advisory lock and RPC; `backend/src/services/confirmation.ts`: mock-equivalent confirmation flow; `backend/test/dpdp-confirmation.test.mjs`.
- Before → after: Parallel submissions and repeated wrong verification values had no defined handling. The RPC locks by normalized email and edition, consumes the token on successful confirmation, increments failed attempts atomically, and records a review-only same network/browser signal against captain registration evidence.
- Why: Prevent duplicate confirmation events and make suspicious shared-device activity visible without treating it as proof of fraud.
- New migration: `20261101150928_dpdp_member_confirmation.sql`.
- How to verify: Submit the same valid token concurrently; exactly one response succeeds. Submit five wrong suffixes; further lookup/confirmation is invalid until a captain/admin regenerates a link. A different browser on the same network does not set the flag.
- WHERE IT SHOWS UP: Admin > squads consent panel displays the flag as a review signal only.
- Rollback: Preserve the lockout and audit fields. If the flag is removed from UI, do not use it for automatic rejection or deletion.

## P3-5: Confirmation-aware sharing and event operations

- Files and functions: `backend/src/services/supabase.ts`: `exportSponsorTalentDirectory`, college aggregation, credential generation and community vote checks; `backend/src/routes/volunteer.ts`; `frontend/src/components/dashboard/sidebar/VolunteerScanner.tsx`.
- Before → after: Current purpose grants alone could feed sponsor export, college metrics, credentials and selected participant features. Those flows now require `confirmation_status='confirmed'` plus current-edition required consent; pending members are excluded while volunteer check-in remains allowed and visibly marked pending.
- Why: A valid captain submission is not a teammate's affirmative confirmation.
- New migration: `20261101150928_dpdp_member_confirmation.sql`.
- How to verify: Keep one member pending with optional career/study/college events present. Sponsor CSV and college totals omit them; scanner check-in succeeds and shows “Consent pending”. Confirm then withdraw career/study in My Privacy; the next export omits them.
- WHERE IT SHOWS UP: Admin sponsor talent CSV, college dashboards/leaderboard aggregates, credentials, community vote, and Volunteer scanner.
- Rollback: Disable exports and non-essential sharing before any rollback; never fall back to historical boolean flags.

## P3-6: My Privacy confirmation status and account self-confirmation

- Files and functions: `backend/src/routes/privacy.ts`; `backend/src/routes/member-consent.ts`: `POST /self`; `frontend/src/components/privacy/MyPrivacy.tsx`; `backend/src/services/confirmation.ts`: `forEmail`.
- Before → after: My Privacy displayed purpose choices but not participant confirmation. It now shows confirmation status and allows an authenticated account holder to self-confirm their matching current-edition participant record; existing withdrawal continues to append revocation events and immediately invalidate participant eligibility.
- Why: Give members a direct authenticated recovery path without exposing a raw link.
- New migration: `20261101150928_dpdp_member_confirmation.sql`.
- How to verify: Sign in as a pending registered member, open Dashboard > Profile > My Privacy, select required choices and self-confirm. Refresh to see Confirmed; withdraw an optional purpose and check the sponsor export again.
- WHERE IT SHOWS UP: `/dashboard` Profile > My Privacy.
- Rollback: Keep the existing withdrawal UI/API. Hide self-confirmation only after support has a secure replacement process.

## P3-7: Onboarder desk consent capture

- Files and functions: `backend/src/routes/member-consent.ts`: `GET /desk/members`, `POST /desk/:id`; `frontend/src/components/privacy/DeskConsent.tsx`; `frontend/src/components/dashboard/sidebar/OnboarderDesk.tsx`.
- Before → after: Staff could record attendance but had no named consent-capture route. Authorized onboarder/coordinator/admin users can find an edition member, obtain their affirmative choices in person, and append `onboarder_desk` ledger events with the authenticated staff ID as recorder.
- Why: Preserve a usable in-person path while distinguishing it from a member-link/self-web confirmation.
- New migration: none beyond `20261101150928_dpdp_member_confirmation.sql`.
- How to verify: Sign in with an onboarder role, select a pending member in Onboarder Desk, record required choices with the member present, then confirm status in My Privacy/Admin panel and ledger method `onboarder_desk`.
- WHERE IT SHOWS UP: `/dashboard` Onboarder Desk.
- Rollback: Remove desk UI before route removal; retain recorded staff attribution and consent history.

## P3-8: Admin review, filters and replacement links

- Files and functions: `backend/src/routes/admin.ts`: consent members/list and replacement-link handlers; `frontend/src/components/dashboard/sidebar/admin/AdminConsentPanel.tsx`; `frontend/src/components/dashboard/sidebar/AdminPanel.tsx`.
- Before → after: Administrators lacked a confirmation operational view. The admin squads area lists member status, filters all/pending/confirmed/flagged, displays pending counts per team, and generates a fresh link for a pending member without showing stored tokens.
- Why: Support follow-up and safe recovery without staff editing consent state directly.
- New migration: none beyond `20261101150928_dpdp_member_confirmation.sql`.
- How to verify: As admin open Dashboard > Admin > squads, apply each filter, inspect per-team pending count, regenerate a pending member link and verify the old link fails while the new link works.
- WHERE IT SHOWS UP: `/dashboard` Admin > squads > Participant consent confirmations.
- Rollback: Disable link generation before hiding this panel. Do not display or recover token hashes.

## P3-9: Deployment headers, logging and validation coverage

- Files and functions: `frontend/public/_redirects`; `frontend/public/_headers`; `backend/src/index.ts`; `backend/src/middleware/rate-limiter.ts`; `backend/test/dpdp-confirmation.test.mjs`; `backend/test/dpdp-db.test.mjs`.
- Before → after: Confirmation-link paths had no static routing/header contract or dedicated test coverage. The Pages configuration routes `/confirm/*` to the static confirmation shell, adds no-store/no-referrer headers, rate limiting keys use a route template instead of a raw token, and database/mock/HTTP tests cover the success and failure paths.
- Why: Keep links usable on static hosting while reducing accidental secret propagation and regression risk.
- New migration: `20261101150928_dpdp_member_confirmation.sql` (covered by disposable local PostgreSQL test).
- How to verify: Build the frontend and request `/confirm/<64-hex-token>` in the deployed preview; it loads the shell with `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. Run `pnpm test` and observe all confirmation tests pass.
- WHERE IT SHOWS UP: Cloudflare Pages routing/headers and Worker request logs.
- Rollback: Remove the fallback/header files only after confirmation links are retired. Keep Worker logging configured to redact route values.

## Part 3 decisions / open questions

- The confirmation URL necessarily contains a raw bearer-like token in its path to meet the requested link format. Browser history is scrubbed and application logs use route templates, but CDN/access-log retention for path values remains an owner/provider configuration question.
- Confirmation expiry uses `event_config.end_at` when available, otherwise `event_date` at 23:59:59 IST plus `duration_hours`. Confirm event configuration semantics before production use.
- Consent withdrawal prevents future internal sharing/export eligibility; it cannot recall data already delivered to sponsors or colleges. Owner needs an external recipient/deletion workflow.
- Same device/network is a review signal, not an automated fraud or eligibility decision.

## M1: Minor participant and guardian data model

- Files and functions: `supabase/migrations/20261101151500_dpdp_minors_model.sql`: participant columns, `enforce_minor_age_on_event_date`, consent-event constraints.
- Before → after: Participants had only adult/self-consent fields. Minors now have minimally scoped DOB and guardian-confirmation data, while consent events can identify guardian-given consent and the guardian-link method.
- Why: Support 13–17 year olds without treating their roster entry as adult self-consent.
- New migration: `20261101151500_dpdp_minors_model.sql`.
- How to verify: In a disposable database, an adult row succeeds with defaults; a minor needs DOB and guardian fields, cannot be captain, and must be 13–17 on the configured event date. `guardian_link` and `guardian_consent_participation` ledger rows insert only through service-role workflow.
- WHERE IT SHOWS UP: no UI change in this model-only part.
- Rollback: Disable minor registration before reverting. Retain consent evidence; do not drop guardian data until the retention decision is applied.

### M1 implementation note

PostgreSQL CHECK constraints cannot query `event_config`. The migration uses a local CHECK for minor shape/captain state and a BEFORE trigger for the required age-on-configured-event-date rule; both reject invalid writes.

## M2: Adult-led registration and minimal minor roster inputs

- Files and functions: `backend/src/types/index.ts`: participant/team schemas; `backend/src/routes/registrations.ts`: roster mapping; `backend/src/services/supabase.ts`: mock team creation; `frontend/src/components/registration/Step2Roster.tsx`; `frontend/src/components/registration/types.ts`; `supabase/migrations/20261101152000_dpdp_minors_registration.sql`.
- Before → after: Every roster member required a personal email and phone. A non-captain can now be marked minor, supplies DOB and guardian contact details instead, and server validation requires an adult captain with the requested explanatory message.
- Why: Minors must join an adult-led team without collecting their own contact identifiers.
- New migration: `20261101152000_dpdp_minors_registration.sql` makes participant email/phone nullable for the minor-only path.
- How to verify: Add a minor in registration Step 2; their email/phone fields disappear and guardian fields are required. A minor captain, a solo minor, or an adult-marked-minor outside 13–17 fails server/database validation.
- WHERE IT SHOWS UP: `/register` Step 2 roster and server registration validation.
- Rollback: Disable minor toggle before reverting schema; do not require newly-created minors to supply email/phone retroactively.

## M3: Guardian confirmation page and API

- Files and functions: `shared/consent.ts`: guardian notice/labels; `backend/src/routes/guardian-consent.ts`; `backend/src/services/confirmation.ts`: guardian links; `frontend/src/pages/guardian/[token].astro`; `frontend/src/components/privacy/GuardianConfirmation.tsx`; Pages headers/redirects.
- Before → after: Minors had no confirmation route. A captain-shared, one-time guardian link now reveals only first name and institution, checks guardian-phone suffix, records guardian participation/media choices, and clears the browser URL.
- Why: Guardian, not minor, provides affirmative consent for a minor's event participation.
- New migration: none; uses M1 model columns and consent-event extensions.
- How to verify: Generate a minor guardian link, open `/guardian/<token>`, submit the matching guardian phone suffix and declaration, then retry the token. It is consumed; five wrong attempts lock it.
- WHERE IT SHOWS UP: `/guardian/<token>` and captain-provided links.
- Rollback: Stop issuing guardian links before hiding the page. Retain ledger evidence and use the grievance route for withdrawal/erasure.

## M4: Minor sharing and self-confirmation restrictions

- Files and functions: `backend/src/services/supabase.ts`: college eligibility, sponsor export and credentials; `backend/src/services/confirmation.ts`: member-link lookup.
- Before → after: A confirmed participant could enter adult sharing flows. Minor rows are excluded from sponsor export, college sharing inputs and credential generation; the adult member-link endpoint treats minor links as invalid.
- Why: Guardian participation/media consent is not sponsor, study, college-sharing or adult self-consent.
- New migration: none.
- How to verify: Seed a confirmed minor with optional consent rows; sponsor CSV, college aggregate and credential generation omit them. Attempting the adult confirmation route returns an invalid-link response.
- WHERE IT SHOWS UP: Admin sponsor CSV, college/leaderboard data, credentials and `/confirm/<token>`.
- Rollback: Disable these public/export flows rather than reintroducing minor personal disclosure.

## M5: Guardian-gated minor check-in

- Files and functions: `backend/src/services/supabase.ts`: `checkInWithToken`; `backend/src/routes/volunteer.ts`.
- Before → after: Check-in considered payment/team eligibility only. A minor now requires both confirmed guardian consent and staff in-person guardian verification; otherwise the scanner receives the required Onboarder-desk message.
- Why: Guardian online consent and identity verification are separate safeguards.
- New migration: none.
- How to verify: Scan a minor before guardian verification and receive `GUARDIAN_CONSENT_PENDING`; set confirmed plus in-person verification and rescan successfully.
- WHERE IT SHOWS UP: Volunteer Scanner and Onboarder Desk handoff.
- Rollback: Keep check-in blocked for minors until a replacement verification control exists.

## M6: Minor operations dashboard

- Files and functions: `backend/src/routes/admin.ts`; `backend/src/services/confirmation.ts`; `frontend/src/components/dashboard/sidebar/admin/AdminConsentPanel.tsx`.
- Before → after: Administrators only saw member confirmation. The panel now filters minor guardian states, reports minor/confirmed/verified totals, and returns guardian links for pending minors.
- Why: Staff need a focused operational view without ID numbers or ID images.
- New migration: none.
- How to verify: Dashboard > Admin > squads filters minors, guardian pending and not verified; regenerate a pending minor and receive a `/guardian/` URL.
- WHERE IT SHOWS UP: Dashboard > Admin > squads.
- Rollback: Disable regeneration before hiding the panel; retain operational records.

## M7: Minor data retention marker and purge runbook

- Files and functions: `supabase/migrations/20261101151500_dpdp_minors_model.sql`: `minor_data_delete_after`; `docs/dpdp/purge-minor-data.sql`.
- Before → after: Minor guardian fields had no documented end-of-retention action. Each minor receives an event-date-plus-30-day deletion marker and the owner has a deliberately non-executed SQL script that nulls identifiers while preserving anonymous participation rows.
- Why: Reduce retention of child and guardian personal data while keeping aggregate operational counts.
- New migration: retention column is included in `20261101151500_dpdp_minors_model.sql`.
- How to verify: Review the script only; on a disposable database seed an expired minor and confirm fields are nulled while the row remains.
- WHERE IT SHOWS UP: no public UI; owner runbook only.
- Rollback: Do not run the purge without approved retention policy and backup. A completed purge is intentionally irreversible for the nulled values.

## R1-R4: Paper guardian form conversion

- Files and functions: `supabase/migrations/20261101153000_dpdp_paper_guardian.sql`; registration schemas/roster; removed guardian page/API; `frontend/src/pages/parent-form.astro`.
- Before → after: Registration collected minor DOB/guardian information and issued guardian links. Registration now uses the normal roster flow only; age is staff-set at entry, the guardian web route is removed, and parents bring a printable paper form.
- Why: Minimise minor data collection before entrance verification.
- New migration: `20261101153000_dpdp_paper_guardian.sql` relaxes the prior minor DOB/guardian trigger and adds the under-13 marker.
- How to verify: `/register` contains no minor fields; `/guardian/<token>` is absent; `/parent-form` prints without sending data.
- WHERE IT SHOWS UP: Registration success and `/parent-form`.
- Rollback: Revert application and migration only with public registration paused. Historical guardian columns remain unused for retention purge.

## R5-R6: Entrance age classification and paper-form operations

- Files and functions: Volunteer scanner, `checkInWithToken`, `classifyEntranceAge`, Onboarder Desk consent panel, Admin consent panel.
- Before → after: Guardian-link status determined minor entry. Scanner staff now choose adult, 13–17, or under-13 after a physical ID check; a minor is sent to the desk until paper-form verification, while under-13 entry is blocked and marked for retention handling.
- Why: Age verification and parent permission happen in person without registration-time minor data collection.
- New migration: uses `under13_flagged_at` from `20261101153000_dpdp_paper_guardian.sql`.
- How to verify: Scan a player, select 13–17, verify check-in blocks; record the paper form at Onboarder Desk and rescan; select Under 13 and confirm entry remains blocked. Admin filters show minors, flagged players and parent-form status.
- WHERE IT SHOWS UP: Volunteer Scanner, Onboarder Desk, Dashboard Admin > squads.
- Rollback: Do not remove the check-in block until an approved entrance safeguarding replacement exists.

## R6-1: Minor self-service restrictions

- Files and functions: `backend/src/routes/privacy.ts`; `backend/src/routes/member-consent.ts`; `backend/src/services/confirmation.ts`.
- Before → after: A player marked minor could still use adult self-confirmation or optional opportunity-sharing controls. Those endpoints now reject minor participation for self-confirmation and career, study-abroad, or college-sharing choices.
- Why: Entry staff classification must immediately enforce the existing minor export exclusions.
- New migration: none.
- How to verify: Mark a participant minor at the scanner, then attempt `POST /api/consent/self` or enable optional sharing in My Privacy; both return 403.
- WHERE IT SHOWS UP: Member confirmation and My Privacy API behavior.
- Rollback: Do not re-enable optional sharing for minors.

## A1: Modal-only registration and signup consent

- Files and functions: `frontend/src/components/privacy/ConsentModal.tsx`; `Step3Review.tsx`; `RegistrationForm.tsx`; `auth/RegisterForm.tsx`; `AuthPortal.tsx`.
- Before → after: Registration and account signup displayed purpose checkboxes in their pages. Their final action now opens the one shared adult-captain modal, and the network request receives its choices only after the modal agree action.
- Why: Present one readable notice and one affirmative action instead of multiple page-level checkboxes.
- New migration: none.
- How to verify: Navigate registration Step 3 or signup; no consent checkbox group appears. Select Confirm/Register, read to the end, optionally toggle opportunities, and agree; only then does the request start.
- WHERE IT SHOWS UP: `/register` Step 3 and `/login` signup.
- Rollback: Restore the former forms only with matching server validation; retain the ledger history.

## A2-1: Server-authored modal consent batches

- Files and functions: `backend/src/services/consent.ts`: `modalConsentEvents`; registration, account registration and spot-registration routes.
- Before → after: Modal clients could submit every optional purpose as false, creating unnecessary ledger events. Server code now always records required adult-captain purposes and appends opportunity purposes only when the modal switch is true.
- Why: Preserve specific affirmative consent while avoiding fabricated opt-out events for untouched optional purposes.
- New migration: none.
- How to verify: Register with the switch off and inspect the event batch: event processing, college sharing, media and age declaration only. Switch on and verify career/study events are additionally present.
- WHERE IT SHOWS UP: Registration, signup and spot registration ledger behavior.
- Rollback: Keep the append-only ledger; revert only the route helper if a compatible UI is restored.

## A2-2: Member-modal recording and neutral arrival status

- Files and functions: `backend/src/types/index.ts`: `MemberConfirmationSchema`; `backend/src/services/confirmation.ts`: `ConfirmationService.confirm`; `backend/src/services/consent.ts`: `modalConsentChoices`; `backend/src/routes/member-consent.ts`; `backend/src/routes/auth.ts`; `backend/src/services/supabase.ts`: consent-filtered export; `supabase/migrations/20261101181548_dpdp_member_modal_consent.sql`; `MemberConfirmation.tsx`; Volunteer Scanner and dashboard check-in callback.
- Before → after: Member confirmation included the captain’s age declaration and could emit all choices. It now accepts and records event processing, college sharing and media, plus only affirmative optional opportunities. The SQL function derives the current four-digit phone suffix after locking the participant row when the modal supplies none. A confirmed, non-minor member remains eligible for an explicitly opted-in export without a captain-only age event; a pending consent is now shown as neutral scanner information after successful entry.
- Why: Keep each participant’s consent specific to the action they can make, preserve export exclusions, and prevent a harmless phone edit from invalidating a legitimate confirmation link.
- New migration: `20261101181548_dpdp_member_modal_consent.sql` replaces only `confirm_participant_consent`; it preserves `SECURITY INVOKER`, locked-row atomicity, restricted execute grants and the append-only ledger writer. It is not applied by this change.
- How to verify: Confirm a member with the switch off and inspect exactly `event_processing`, `college_sharing`, `event_media`; switch on and inspect the two opportunity events too, with no age declaration. Edit that member’s phone before confirming and submit without phone digits; confirmation succeeds. Mark a participant minor and request opportunities through member, My Privacy or profile routes; it is rejected. Scan an unconfirmed adult and observe entry succeeds with “Consent confirmation is still pending.”
- WHERE IT SHOWS UP: `/confirm/<token>`, My Privacy/profile consent endpoints, sponsor export eligibility, and Dashboard > Volunteer Scanner.
- Rollback: Stop serving the member modal before reverting the application and migration together. Do not delete consent events; retain the current-consent view and use withdrawal events for changed choices.

## A3: Modal, ledger and removed-route regression coverage

- Files and functions: `backend/test/dpdp-consent.test.mjs`; `backend/test/dpdp-confirmation.test.mjs`; `frontend/test/dpdp-modal.test.mjs`.
- Before → after: The shared modal and member-specific ledger behavior had no direct regression tests. Tests now cover scroll-gated agree, optional default-off, captain/member purpose batches, edited-phone confirmation, minor opportunity rejection, page-level checkbox removal, and removed guardian API/page routes.
- Why: Ensure the consent flow cannot silently reintroduce an adult declaration for members, synthetic optional events, or a removed guardian web route.
- New migration: none.
- How to verify: Run `pnpm --dir backend test`, `pnpm --dir frontend test`, backend and frontend typechecks, and `pnpm --dir frontend build`. The member-confirmation test changes a member phone before posting without digits, proving the server-derived current suffix path.
- WHERE IT SHOWS UP: Automated backend and frontend test suites; no new runtime surface.
- Rollback: Revert the tests only together with the behavior they specify; do not relax ledger/export/minor checks to make a test pass.

## U1: Shared consent modal visual consistency

- Files and functions: `frontend/src/components/privacy/ConsentModal.tsx`; `MemberConfirmation.tsx`; `ConsentFields.tsx`; `privacy.css`.
- Before → after: The shared modal and confirmation shell used dense inline styles and generic controls. They now share the established ink/orange card system, readable scroll region, purpose cards, consistent button hierarchy, visible focus treatment, and a mobile bottom-sheet layout.
- Why: Make a consequential privacy choice clear and consistent with the existing VAYUTHON registration and dashboard visual language without changing the choice flow.
- New migration: none.
- How to verify: Open the modal from registration, signup, and a member confirmation link at desktop and narrow widths. Confirm the agree action is still disabled until the notice is read, the optional switch remains off initially, language switching, cancel, and agree retain their existing outcomes.
- WHERE IT SHOWS UP: `/register` Step 3, `/login` signup, `/confirm/<token>`, in-person choice fieldsets, and dashboard privacy controls.
- Rollback: Revert this presentation-only commit. No consent records, validation, or server behavior are changed.

## U2: Future minor-operation UI inventory and style notes

- Files and functions: `docs/dpdp/ui-style-notes.md`.
- Before → after: The future-facing age, paper-form, and admin-consent styling had no consolidated implementation note. The document now inventories the existing scanner, desk and admin surfaces, identifies the parent-call workflow as not built yet, and records reusable visual rules.
- Why: Keep future DPDP operational screens visually consistent without broadening the current feature scope.
- New migration: none.
- How to verify: Review the inventory against `VolunteerScanner.tsx`, `DeskConsent.tsx`, and `AdminConsentPanel.tsx`; no runtime behavior or server route changes should appear.
- WHERE IT SHOWS UP: Developer documentation for future scanner, paper-form and admin work; no new runtime UI.
- Rollback: Revert the documentation-only commit if the design system changes.

## U3: English-only consent dialog above the page

- Files and functions: `ConsentModal.tsx`; `privacy.css`; `shared/consent.ts`: modal display copy.
- Before → after: The language toggle exposed unfinished Telugu translation, and ancestor stacking contexts could contain the overlay. The dialog now uses English only and renders through a React portal into the document body, above page layers.
- Why: Keep the notice readable and the dialog clear of page containers.
- New migration: none.
- How to verify: Run frontend tests, TypeScript and build; open registration/signup/member confirmation on desktop and mobile and check the overlay covers the page. Optional sharing remains off initially and agree retains its scroll gate.
- WHERE IT SHOWS UP: `/register` Step 3, `/login` signup, and member confirmation.
- Rollback: Revert this commit; server validation and consent ledger are unchanged.

## U4: Professional consent dialog copy

- Files and functions: `frontend/src/components/privacy/ConsentModal.tsx`.
- Before → after: Removed visible legal-review placeholder labels and repeated placeholder paragraphs. Each section now explains its topic using the existing privacy notice and consent-purpose labels, with a link to the full notice.
- Why: Make the dialog clear and ready for participants to read.
- New migration: none.
- How to verify: Run frontend tests, TypeScript and build. Open the dialog and confirm all eight sections contain relevant copy and no placeholder labels appear.
- WHERE IT SHOWS UP: Registration Step 3, signup and member confirmation consent dialogs.
- Rollback: Revert this copy-only change; consent choices, validation and ledger behavior are unchanged.

## U5: Participant terminology in consent dialogs

- Files and functions: `shared/consent.ts`: modal age copy; `frontend/src/components/privacy/ConsentModal.tsx`: optional-sharing hint.
- Before → after: Replaced “players” with “participants” throughout the consent dialog.
- Why: Use consistent event terminology.
- New migration: none.
- How to verify: Open captain and member consent dialogs; age statements and the optional-sharing hint use “participants”. Frontend consent regression tests and diff checks pass.
- WHERE IT SHOWS UP: Registration Step 3, signup and member confirmation consent dialogs.
- Rollback: Revert this wording-only commit; requirements and consent behavior are unchanged.

## V1: Browser inventory and before screenshots

- Files and functions: `scripts/dpdp-ui-capture.mjs`; `docs/dpdp/ui-diff.md`; `docs/dpdp/ui-screens/before-*`; root Playwright development dependency.
- Before → after: Added repeatable browser captures and concrete reference-versus-consent observations, including inherited global section spacing and inconsistent controls.
- Why: Ground the visual correction in actual rendered screens.
- New migration: none.
- How to verify: Start the frontend dev server and run `node scripts/dpdp-ui-capture.mjs before`; API responses and scanner decoding are browser-only synthetic fixtures.
- WHERE IT SHOWS UP: Developer visual evidence for registration, signup, confirmation, My Privacy, volunteer scanner and parent form.
- Rollback: Revert this evidence/tooling commit. `.hintrc` remains untracked: no Webhint project task requires it.

## V2: Match consent surfaces to project styling

- Files and functions: Shared privacy CSS/modal, My Privacy, member loading status, scanner feedback, parent form, font loading and UI style notes.
- Before → after: Removed inherited page spacing from dialogs; use global tokens, project button classes and AA ink-on-orange actions. Added native top-layer modal presentation, keyboard containment/restoration, full-height safe-area phone layout, fixed action area, scroll fade/cue, English/Telugu display and Noto Sans Telugu fallback. Aligned privacy headings, controls and feedback; parent form now has token styling and A4 print rules.
- Why: Resolve the concrete visual mismatches documented in `ui-diff.md`.
- New migration: none.
- How to verify: Frontend TypeScript and consent regression tests pass; compare before/after screenshots and run the V3 browser checks. Member Cancel/Escape retains its existing caller behavior.
- WHERE IT SHOWS UP: Dashboard registration modal, login signup modal, member confirmation, Profile > My Privacy, scanner status and `/parent-form` screen/print.
- Rollback: Revert this presentation commit. Existing consent defaults, read gate, payloads, server validation and ledger are unchanged.

## V3: Browser verification and final English-only presentation

- Files and functions: `scripts/dpdp-ui-verify.mjs`; capture script; `ui-diff.md`; screenshot index, after screenshots and A4 PDF; shared modal, parent form and font loading.
- Before → after: Browser checks caught and corrected the Tab-cycle gap, named-scroll-region semantics and print hover shadow. The owner's final direction removes the language switch, translated dialog/parent-form text and Telugu font downloads. Paper fields now stack on phones and pair in print.
- Why: Finish the visual pass with reviewable evidence and preserve the final English-only preference.
- New migration: none.
- How to verify: `pnpm test` passes 57 frontend and 172 backend tests, zero skips. Both typechecks and the 35-page production build pass. `node scripts/dpdp-ui-verify.mjs` checks actual rendered DOM at 390/768/1280: Tab/Shift+Tab containment, visible focus, Escape/focus restoration in signup, default-off optional sharing, read gate/cue, English-only content, reduced motion and loading/error/disabled/success states. Axe reports zero violations in scoped regions; modal contrast remains an axe overlap limitation, supplemented by computed text contrast checks (minimum 4.57:1). Print evidence is a one-page A4 PDF with no navigation, controls or shadows.
- WHERE IT SHOWS UP: Registration/signup/member dialogs, Profile > My Privacy, volunteer scanner consent status, and `/parent-form`; all artifacts are indexed in `docs/dpdp/ui-screens/README.md`.
- Remaining differences: Member cancellation still reports an error without dismissing the modal because its caller behavior is outside this scope. Parent-form legal-review wording is retained. Browser tests use synthetic API/QR fixtures, not live persistence or camera hardware; Chrome only. The existing build chunk-size warning remains.
- Rollback: Revert this verification/final-presentation commit. No server, ledger, validation, eligibility or submission payload changes were made. `.hintrc` is not required by build/tests and remains untracked under the explicit preserve rule. No push, merge, deploy or email performed.

## U7: Remove remaining placeholder markers

- Files and functions: `shared/consent.ts`: guardian notice copy/comment; `/parent-form`; documentation and refreshed visual evidence.
- Before → after: Removed the remaining user-visible legal-review prefixes and placeholder markers in source/documentation. The internal legal-review reminder remains a plain comment.
- Why: Keep participant-facing notices free of implementation placeholders.
- New migration: none.
- How to verify: Search tracked text for standalone placeholder task markers; run frontend tests, TypeScript, build and the browser verification script. Refreshed parent-form screenshots and A4 output show the clean notice.
- WHERE IT SHOWS UP: `/parent-form` screen and print; shared guardian notice copy.
- Rollback: Revert this wording-only commit. No consent choices, validation, server or ledger behavior changed.

## U8: Separate profile editing from privacy choices

- Files and functions: `ProfileWorkspace.tsx`; dashboard view types/routing/header; shared privacy styles; browser capture/verification scripts and visual evidence.
- Before → after: Privacy choices appeared before the profile form and loaded on every profile visit. Profile now contains only its existing editing form followed by a short “Manage privacy choices” link. That link opens the separate authenticated `#privacy` workspace with a back-to-profile link; no privacy item is added to the main navigation.
- Why: Let participants finish their profile and manage consent separately when they choose.
- New migration: none.
- How to verify: Frontend tests, TypeScript and build; browser checks at 390/768/1280 confirm no consent form or consent request on Profile, navigation from the text link, existing privacy loading/error/save states, and no new sidebar entry. Updated screenshots show both views.
- WHERE IT SHOWS UP: Dashboard > My Profile, below Save Profile; separate Dashboard > My Privacy workspace reached from that link. Privacy notice instructions now name the link.
- Rollback: Revert this navigation/presentation commit. Profile submit fields, consent API payloads, server validation and ledger remain unchanged. Existing profile-role access also governs the privacy view.

## U9: Explain limited legal and safety disclosures

- Files and functions: `shared/consent.ts`: `LEGAL_SAFETY_NOTICE`; public privacy policy and shared consent modal.
- Before → after: The policy mentioned fraud prevention but did not explicitly describe legal/safety disclosures. It now explains necessary disclosures for legal obligations or valid court orders and, where permitted by law, fraud investigations, security incidents and participant/website safety. Recipients are limited to relevant authorities or parties needing the information. Optional sponsor sharing still requires opt-in.
- Why: Make the exceptional disclosure purposes transparent without claiming an unrestricted right to share information.
- New migration: none.
- How to verify: Frontend tests, TypeScript and build; inspect Privacy Policy > Data Sharing & Non-Disclosure and the modal's “Who else can see it” section.
- WHERE IT SHOWS UP: `/privacy` and registration/signup/member consent dialogs.
- Reference: Official DPDP Act text, sections 7 and 17: https://www.meity.gov.in/static/uploads/2024/02/Digital-Personal-Data-Protection-Act-2023.pdf. The policy wording remains conditional on applicable law; it does not assert that every statutory provision is already in force.
- Rollback: Revert this copy-only commit. No server, consent-purpose, notice-version, validation, ledger or disclosure implementation changes.

## U10: Let members confirm later without recording consent

- Files and functions: `ConsentModal.tsx`: member secondary action; `MemberConfirmation.tsx`: local dismissal state; `frontend/test/dpdp-member-dismiss.spec.mjs`; browser verification script and UI notes.
- Before → after: Member cancellation left the modal mounted with an error. Members now see a project-secondary “Not now” button; clicking it or pressing Escape closes the modal and shows: “No problem. You can still take part. Open your link again any time to confirm.” Registration/signup retain their Cancel label and behavior.
- Why: Allow members to defer their own confirmation without implying participation is blocked.
- New migration: none.
- How to verify: Two Playwright tests exercise the actual member page through browser-only mock APIs, including an optional-sharing selection before dismissal. Each asserts no mutation requests, only the initial confirmation GET, a neutral page without an alert, and reuse of the original token URL with a second GET and fresh unchecked choices. Run `pnpm exec playwright test frontend/test/dpdp-member-dismiss.spec.mjs --workers=1 --reporter=line --output=/tmp/dpdp-dismiss-results` against the local frontend dev server. Full `pnpm test`: 57 frontend and 172 backend tests pass, zero skips. Both typechecks and the 35-page frontend build pass.
- WHERE IT SHOWS UP: `/confirm/<token>` member consent modal and its deferred-confirmation page.
- Rollback: Revert this commit. Dismissal changes only local UI state: no consent submission, consent events, member confirmation update or token consumption; the original link can be opened again. No server, ledger or validation changes.

- Editor configuration: ignored the root `.hintrc` Webhint config; file contents unchanged. WHERE IT SHOWS UP: local editor diagnostics and Git status only.

## M0: Read-only minor workflow inventory

- Files and functions: `docs/dpdp/minors-status.md`; audited scanner, desk consent, classification/check-in services, ledger migrations and public/export projections.
- Before → after: Recorded present/partial/missing features with file references; identified timestamp-only approval, non-atomic classification, missing guardian attribution in SQL, missing call history and public reclassification gaps.
- Why: Reuse built features and keep M1 bounded to the requested parent approval workflow.
- New migration: none.
- How to verify: Compare the inventory with the listed source files and migration history; runtime code is unchanged by M0.
- WHERE IT SHOWS UP: Developer audit documentation only.
- Rollback: Revert the audit documentation commit; no data or runtime changes.

## M1: Parent call approval at the Onboarder desk

- Files and functions: `supabase/migrations/20261101192555_minor_guardian_calls.sql`: tables `minor_guardian_calls` and `phone_reveal_audit`, functions `record_minor_guardian_call`, `set_minor_no_photo`, `reveal_guardian_phone`, `check_in_guardian_approved`, `classify_minor_entrance`; `backend/src/services/supabase.ts`: `recordMinorGuardianCall`, `setMinorNoPhoto`, `revealGuardianPhone`, `checkInGuardianApproved`, `checkInWithToken`; `backend/src/services/confirmation.ts`: `list` with `teamName` and `guardianApproval`; `backend/src/routes/member-consent.ts`: `POST /desk/:id/parent-approval`, `POST /desk/:id/guardian-verify`, `POST /desk/:id/no-photo`, `POST /desk/:id/reveal-phone`; `backend/src/routes/volunteer.ts`: `POST /checkin-token` blocking minors until approval with message "Do not admit - see Onboarder desk"; `frontend/src/components/privacy/DeskConsent.tsx`: Parent approval panel supporting phone call verification with scripted dialogue, dial button, confirmation checks, notes, outcome actions (agreed, no answer, refused), and paper backup workflow; `backend/test/dpdp-minors-m1.test.mjs`: full test coverage.
- Before → after: Minors previously lacked a parent phone call approval flow and stayed gated only by an in-person paper form timestamp. Onboarders can now conduct a structured English parent verification call with a scripted dialogue, record phone attempts, refusal, or agreement, and paper backup records an auditable call row with method 'paper'. Minors remain strictly blocked at the scanner until an approval record exists ('agreed'); refusals and two unanswered attempts keep entry blocked with "Do not admit - see Onboarder desk".
- Why: Provide a secure, verifiable, and auditable guardian consent workflow for minors (13–17) with atomic ledger updates while avoiding unauthorized storage of sensitive ID numbers or documents.
- New migration: `supabase/migrations/20261101192555_minor_guardian_calls.sql`.
- How to verify: Run `pnpm test` (all 178 backend tests and 57 frontend tests pass, including `backend/test/dpdp-minors-m1.test.mjs` verifying required fields, two unanswered attempts, refusal, paper approval, call approval, and no-photo sticker). Run `node scripts/dpdp-minors-ui.mjs after` to verify UI rendering and screenshot capture at 390px and 1280px.
- WHERE IT SHOWS UP: `/dashboard#onboarder` (Onboarder Desk > Parent approval panel), `/dashboard#volunteerScan` (Volunteer Station Scanner).
- Rollback: Revert this commit and migration `20261101192555_minor_guardian_calls.sql`. Keep scanner blocked for unverified minors.

## M2: Dedicated in-person desk consent and parent approval page

- Files and functions: `frontend/src/pages/desk/consent.astro`: dedicated Astro page under DashboardLayout; `frontend/src/components/privacy/DeskConsentStation.tsx`: dedicated station with role guard, search, camera QR scanner, query param preselection, parent call dialogue, paper backup, no-photo sticker, and adult in-person consent; `frontend/src/components/dashboard/sidebar/OnboarderDesk.tsx`: removed old inline DeskConsent placement and replaced with dedicated station link card; `frontend/src/components/dashboard/DashboardSidebar.tsx`: added direct Desk Consent navigation links for onboarder, coordinator, and admin; `frontend/src/components/dashboard/sidebar/VolunteerScanner.tsx`: added "Send to Onboarder desk →" action button in error box linking to `/desk/consent?id=<participantId>`; `frontend/src/components/DashboardApp.tsx`: attached participantId on checkin failure; `backend/src/routes/volunteer.ts`: included participantId on checkin failure; `backend/test/dpdp-minors-desk-page.test.mjs`: role access (allowed/denied), preselected participant lookup, approval unblocking scanner; `frontend/test/dpdp-desk-consent-page.test.mjs`: page existence, old placement removed, sidebar links, role access rules, scanner redirect button; `scripts/dpdp-desk-page-ui.mjs`: visual capture script.
- Before → after: In-person consent and parent approval were previously embedded directly inside the dashboard spot registration panel (`OnboarderDesk.tsx`). They are now housed on a dedicated staff-only page `/desk/consent` accessible to onboarder, coordinator, and admin roles (other roles see an access restricted screen; logged-out users are sent to login). The spot registration panel now features a clean link card to the station, and navigation menus for authorized roles feature direct links. The entrance scanner "Send to Onboarder desk" message now features a direct action link that opens `/desk/consent` with the blocked participant preselected by ID without leaking personal data in the URL.
- Why: Decouple in-person consent and minor safeguarding workflows from squad spot registration, providing a dedicated, focused station with QR scanning, search, and seamless referral links from entrance scanning.
- New migration: none.
- How to verify: Run `npm test --prefix backend` (182 passed), `npm test --prefix frontend` (62 passed), `./frontend/node_modules/.bin/tsc --noEmit --project frontend/tsconfig.json`, `npm run typecheck --prefix backend`, `npm run build --prefix frontend`. Run `node scripts/dpdp-desk-page-ui.mjs` to capture mobile (390px) and desktop (1280px) screenshots with 0 browser errors.
- WHERE IT SHOWS UP: `/desk/consent` (dedicated page), `/dashboard#onboarder` (spot registration link banner), `/dashboard#volunteerScan` (scanner redirect action), and Dashboard sidebar navigation for Onboarder, Coordinator, and Admin roles.
- Rollback: Revert this commit. Re-mounts inline consent in `OnboarderDesk.tsx` and restores the standard text error on the scanner without the preselected desk referral link.

## F1: Isolate Vite build and dev dependency caches for React 19 JSX dev runtime

- Files and functions: `frontend/astro.config.mjs`: `vite.cacheDir` dynamic configuration based on `process.env.NODE_ENV`.
- Before → after: `astro build` and `astro dev` shared a single Vite dependency pre-bundle directory (`node_modules/.vite`). When `astro build` pre-bundled `react/jsx-dev-runtime` in production mode, `react-jsx-dev-runtime.production.js` emitted `exports.jsxDEV = void 0`. Subsequent or parallel `astro dev` sessions served this cached stub, causing React 19 client components to throw runtime exceptions (`Uncaught TypeError: _jsxDEV is not a function at AuthPortal`). Setting `cacheDir` to `node_modules/.vite-build` during production builds completely isolates build caches from the dev server cache (`node_modules/.vite`), where `exports.jsxDEV` remains the development function.
- Why: Prevent production build dependency pre-bundling from corrupting local development server runtime execution of React 19 islands.
- New migration: none.
- How to verify: Run `npm run build --prefix frontend` followed by launching the dev server and loading `/login` and `/desk/consent` via Playwright. Confirm `PAGE ERRORS: []` and that `AuthPortal` renders without exceptions.
- WHERE IT SHOWS UP: `/login`, `/desk/consent`, and all client-rendered React islands across the application during development.
- Rollback: Revert changes in `frontend/astro.config.mjs`.

## M3: Phone privacy, call history, staff counts/filters, and retention purge

- Files and functions: `shared/consent.ts`: `maskPhone` utility formatting phone numbers as `"98••••••21"`; `backend/src/services/confirmation.ts`: attached `callHistory` and masked `guardianApproval` in Supabase live and mock data paths; `backend/src/routes/member-consent.ts`: calculated and returned `minorCounts` on `GET /desk/members`; `backend/src/routes/admin.ts`: added 5 minor filters (`minor_waiting`, `approved_call`, `approved_paper`, `refused_no_answer`, `under13_flagged`) and attached `minorCounts` on `GET /api/admin/consent/members`; `backend/src/services/supabase.ts`: `recordMinorGuardianCall` returns masked phone; `classifyEntranceAge` marks `under13` as `age_category: 'minor'` and automatically revokes career/study opt-ins; `revealGuardianPhone` logs `phone_reveal_audit` and returns unmasked phone only to authenticated staff; `frontend/src/components/privacy/DeskConsentStation.tsx`: added staff Minor Status Counts & Filters stat strip (5 interactive count cards), per-participant call & verification history display with masked phone, and authenticated `POST /api/consent/desk/:id/reveal-phone` with `(Revealed - audited)` status badge; `frontend/src/components/dashboard/sidebar/admin/AdminConsentPanel.tsx`: added 5 minor filters to dropdown, minor stats display in header, per-participant call history with masked phone numbers, and audited "Reveal" button; `docs/dpdp/purge-minor-data.sql`: extended retention purge script to cover `minor_guardian_calls`, `phone_reveal_audit` rows tied to minors, and participants marked under 13 (`minor_data_delete_after = event end + 30 days`), complete with a safe read-only dry-run query (`SELECT count(*) ...`) and transaction execution runbook; `backend/test/dpdp-minors-regression.test.mjs`: comprehensive 8-suite regression tests; `frontend/test/dpdp-minors-e2e.spec.mjs`: Playwright end-to-end integration test exercising scanner minor rejection -> follow referral link to `/desk/consent` -> parent call approval -> re-scan -> check-in pass; `scripts/dpdp-m2-screenshots.mjs`: automated visual verification script capturing `/desk/consent`, phone reveal, and admin panel at 390px and 1280px viewports into `docs/dpdp/ui-screens/`.
- Before → after: Parent phone numbers were previously returned in raw plain text or omitted. They are now masked everywhere (`"98••••••21"`) in desk UI, admin lists, API responses, and call history. An authenticated POST reveals the full number and writes an immutable `phone_reveal_audit` record, with phone numbers never placed in URLs or query strings. Staff stations and admin panels now provide per-participant call history and live aggregate count badges and filters across all 5 minor status states. The data retention purge script now cascades cleanly over guardian call logs, reveal audits, and under-13 records with dry-run verification.
- Why: Comply with DPDP Act 2023 Section 9 minor data safeguarding principles: minimize personal data exposure by masking phone numbers, ensure accountability via audited access, provide staff with full operational visibility, and guarantee timely data erasure past event completion.
- New migration: none (uses existing schema from `20261101192555_minor_guardian_calls.sql`).
- How to verify: Run `node --test backend/test/dpdp-minors-regression.test.mjs` (8/8 pass); run `pnpm exec playwright test frontend/test/dpdp-minors-e2e.spec.mjs --reporter=line` (passes); run `npm test --prefix backend` and `npm test --prefix frontend` (all pass); capture UI screenshots with `node scripts/dpdp-m2-screenshots.mjs`.
- WHERE IT SHOWS UP: `/desk/consent` (stats strip, filters, call history, reveal button), `/dashboard#admin/squads` (Admin consent panel stats, filters, call history, reveal button), and database retention runbook `docs/dpdp/purge-minor-data.sql`.
- Rollback: Revert this commit. Parent phones will no longer be masked or audited on reveal; admin filters and purge script extensions will be removed.

## C1: De-clutter Admin Squads view and consolidate consent into dedicated /desk/consent station

- Files and functions: `frontend/src/components/dashboard/sidebar/AdminPanel.tsx`: removed embedded `<AdminConsentPanel />` from `activeSubView === 'squads'`, added direct `Desk Consent ↗` link in Squads header action bar; `scripts/dpdp-m2-screenshots.mjs`: updated visual captures to verify clean Squads panel at 390px and 1280px; `docs/dpdp/ui-screens/README.md`: documented clean Squads captures.
- Before → after: Admin Squads tab (`#admin/squads`) previously had the entire `Participant consent confirmations` panel hardcoded at the top of the screen, pushing down team registrations, rosters, and operational KPI telemetry. The embedded component is now removed from the Squads view, restoring Squads to a focused team registration workspace with a compact `Desk Consent ↗` button in its header action bar alongside the existing sidebar navigation link pointing to the dedicated `/desk/consent` station.
- Why: Consolidate consent, minor safeguarding, parent call dialogue, paper verification, and phone privacy into the dedicated `/desk/consent` station (which already supports admins), eliminating duplicate UI and de-cluttering the admin team management interface.
- New migration: none.
- How to verify: Run `npm test --prefix backend` and `npm test --prefix frontend`; run `npm run build --prefix frontend`; run `node scripts/dpdp-m2-screenshots.mjs` to capture clean Squads screenshots (`after-admin-squads-clean-390.png` and `after-admin-squads-clean-1280.png`).
- WHERE IT SHOWS UP: `/dashboard#admin/squads` (clean Teams & Participants workspace with header `Desk Consent ↗` shortcut).
- Rollback: Revert this commit to re-mount `<AdminConsentPanel />` in `AdminPanel.tsx`.

## C0: Confidential conduct architecture audit

- Created `dpdp-conduct-scoring` from `dpdp-minors-final` and documented integration boundaries in `conduct-status.md`.
- Confirmed this is a new implementation and existing admin authorisation is the organiser boundary.
- Baseline: backend typecheck, frontend TypeScript, Astro build and complete test suites passed (190 backend tests).
- No live database changes, deployment, push or merge.

## C1: Private conduct schema

- Added private settings, rubric items, reason codes, marks and audit tables with RLS and no client-role grants.
- Service-only transaction serialises rubric changes and marks; corrections void the original and insert a replacement atomically. Duplicate active items and automatic keys are constrained.
- Validation: migration reviewed against existing team/participant/config keys; no live migration executed. Local database runtime verification pending (Docker daemon unavailable).

## C2: Calculation engine and storage parity

- Added strict rubric validation (100/60/20 base totals, detailed-only bonus up to 5), expected-round averaging, category breakdown and read-only weighted preview.
- Unassessed scores remain null. Same engine applies to every participant, independent of age.
- Added DatabaseService conduct entrypoint and minimal internal subjects projection with matching mock behaviour.
- Validation: 12 calculation/storage tests passed; backend typecheck passed. Production rubric allocations intentionally require organiser configuration.

## C3: Organiser APIs and confidential reporting

- Mounted conduct reads, writes, export and weighted preview under the existing admin-only middleware, with no-store responses.
- Added timestamp-based submission suggestions and opening attendance suggestions requiring organiser verification, complete-assessment award recommendations, and CSV formula escaping.
- Closed a pre-existing authentication weakness: live database sessions no longer accept development `mock-jwt-` tokens.
- Validation: 18 new engine/API tests passed, including every ordinary staff role denied and production mock-token rejection; backend typecheck passed.

## C4: Mobile organiser workspace

- Added admin-only Conduct Evaluation navigation with Evaluate, Team standings, Recognition, Rubric & rounds, Mark history and Combined preview tabs.
- Search/code lookup and camera scanning, configurable criteria/reason codes/custom rounds, rubric lock, category breakdowns, recommendations, CSV and void-and-replace correction are available.
- Tab-local offline submissions use stable IDs, organiser/event scoping, 12-hour expiry, online/manual retry and clearing on existing logout paths. Only network/server failures queue; rejected records are retained for review.
- Validation: frontend TypeScript, Astro build and frontend tests passed, including queue deduplication, failed retry retention, acknowledgment, expiry and logout. Integrated screenshots and end-to-end follow in C6.

## C5: Privacy notice and retention

- Added the requested conduct data-use sentence, bumped notice version to `v2-2026-11-conduct`, added the public privacy paragraph with `TODO: legal review`, and included the sentence in the active consent modal.
- Replaced stale notice constants in guardian/privacy callers and added a new migration for matching consent SQL functions. Historical evidence is preserved; no grants are backfilled as new consent.
- Internal allocation/formula copy now comes from the authenticated API rather than public frontend assets.
- Added append-only mark/audit protections and owner-run anonymisation for expired minor/under-13-linked team and individual records, including original audit payloads. Adult retention duration remains a legal/owner decision before release.
- Validation: isolated PostgreSQL test passed for client-role denial, idempotent insert, rollback on invalid correction, atomic replacement, immutable history and retention redaction. No live migration or purge was executed.

## C6: Conduct verification and review handoff

- Added real PostgreSQL access/correction/retention and full-migration notice tests; hardened automatic replay transaction guards and CSV exports.
- Submission deadline rules are organiser-triggered and idempotent; opening attendance remains a confirmation-only suggestion. Automatic items require a configured reason code.
- Browser checks at 390px and 1280px passed offline submission/reload/retry, database-service persistence and rendered admin totals, six-tab navigation and overflow checks. Before/after screenshots and result JSON are under `ui-screens/conduct-*`.
- Final validation: backend typecheck, frontend TypeScript, Astro build (36 pages), 215 backend tests and 67 frontend tests passed with no skipped tests. See `conduct-handoff.md` for the coverage matrix and verification boundaries.
- `supabase migration list --linked` failed with insufficient account privileges (403); no live migrations ran. Inventory covers 53 filenames across eight local DPDP branches and flags a historical content variant.
- Review decisions: production rubric allocations must be configured; privacy/legal wording and adult retention remain owner decisions. No push, merge or deployment. Stop for owner review.
