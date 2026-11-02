# Confidential conduct evaluation — C0 architecture audit

Branch: `dpdp-conduct-scoring`, based on `dpdp-minors-final` at `a2cd308`.
This is a new feature. No conduct tables, routes, rubric, or services exist on any local branch.

## Reuse and boundaries

- `backend/src/routes/admin.ts` applies `requireAuth(['admin'])` before child routers. The existing `admin` role is the authorised organiser boundary; no new scoring roles.
- `DatabaseService` uses a server-side service-role client and explicitly gated in-memory storage for tests. Add matching live/mock operations.
- Jury rounds, scores, podium lock, public leaderboard, sponsor/college exports remain unchanged. Conduct preview reads technical results but never writes them.
- `AdminPanel.tsx` and `DashboardSidebar.tsx` provide organiser navigation. Use existing dashboard fonts, buttons, white/slate cards and compact tab styles. Reset public section defaults locally.
- Shared consent text/version live in `shared/consent.ts`; `/privacy` is the public notice surface.
- `docs/dpdp/purge-minor-data.sql` is owner-run only and must include new personal conduct data without removing applicable guardian safeguards.

## Requirements reconciliation

The confidential policy supersedes earlier suggestions of participant-visible scores, age-dependent scoring, and conduct eligibility filtering. Conduct never changes actual technical selection or ranking. All ages use identical calculations. Disciplinary fairness is a separate organiser process.

The attachment provides seven category names and totals (detailed 100 plus up to 5 bonus; simple 60; individual 20), but no item-by-item point allocation table. It references original C0–C6 without defining their contents. Do not present invented allocations as approved criteria. Expose configurable allocations and require exact base totals before locking. Unconfigured rubrics cannot accept marks. Three initial rounds are provided; custom rounds are configurable.

Combined preview: technical × (1 − weight) + conduct scaled to 100 × weight. Weight is configurable in [0,1]. Preview is read-only; detailed bonus is shown separately and normalised preview is capped at 100.

## Implementation parts

- C0: architecture audit and baseline.
- C1: private schema, atomic mutation boundary, immutable correction audit.
- C2: scoring engine, configuration validation, DatabaseService/mock parity.
- C3: organiser-only APIs, confidential exports and automatic suggestions.
- C4: mobile organiser workspace, configuration, marks, correction and pending queue.
- C5: privacy notice/version and owner-run retention instructions.
- C6: integration/security/calculation/offline tests, screenshots and owner handoff.

## Baseline verification

Backend typecheck, frontend TypeScript, Astro build, complete frontend/backend suites passed before implementation (190 backend tests). No live database was changed. No push, merge, deployment, or email.

## Implementation outcome

C0–C6 implementation and local verification are documented in `conduct-handoff.md`. Private conduct configuration uses `conduct_settings` rather than adding confidential fields to publicly projected `event_config`. Four new migrations were prepared and replayed locally. Production starts with no rubric allocations; scoring is blocked until the organiser configures and locks the required profile totals.

Final checks passed: 215 backend tests, 67 frontend tests, backend/frontend TypeScript and 36-page Astro build. Browser mobile/desktop offline retry and persisted-to-rendered totals passed. Live migration listing was attempted but denied by Supabase account privileges; no live schema was changed. Await owner review.
