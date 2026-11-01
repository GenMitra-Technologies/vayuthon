# DPDP implementation changelog

Repository-only implementation. No live migration, token rotation, deployment, push or email performed.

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
