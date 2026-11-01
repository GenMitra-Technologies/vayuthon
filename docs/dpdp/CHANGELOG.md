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
