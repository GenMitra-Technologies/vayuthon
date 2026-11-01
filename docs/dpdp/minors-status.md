# M0 minor-workflow audit

Audited `dpdp-minors-final` created from `dpdp-ui-fix` at `b9b2791`. This records the pre-M1 state; the audit changes no runtime behavior. No live database inspected or migrated.

| Item | Status before M1 | Evidence / limitation |
| --- | --- | --- |
| Scanner age buttons | Present | `frontend/src/components/dashboard/sidebar/VolunteerScanner.tsx`: 18 or older, Under 18 (13-17), Under 13. Reuse them. |
| Age classification | Partial | `backend/src/services/supabase.ts`: `classifyEntranceAge` sets `age_category`; paper migration removes registration-time DOB/guardian trigger. Classification and opportunity revocation are separate transactions. |
| Under-13 marker | Partial | `20261101153000_dpdp_paper_guardian.sql`, `classifyEntranceAge`, `checkInWithToken`: timestamp blocks entry, but marking under 13 alone does not set minor status or revoke opportunities. |
| Paper approval | Present, partial evidence | `DeskConsent.tsx`, `member-consent.ts` `/desk/:id/guardian-verify`: ID type only, verification timestamp and ledger grants exist. No immutable approval record, guardian name, or atomic participant/ledger write. Preserve action and ID-type selection. |
| No-photo sticker | Present, partial access | Same desk route writes `event_media=false`. Button is only shown for unverified minors; a previously approved minor cannot request it from this panel. |
| Opportunity revocation on minor classification | Present, partial atomicity | `classifyEntranceAge` appends false career/study events; failure after updating age can leave stale ledger state. Export paths still exclude minors independently. |
| Sponsor/career/study exports | Present | `DatabaseService.getSponsorExportCsv`: confirmed non-minor plus current purpose consent; `privacy.ts`, `auth.ts`, member confirmation reject minor opportunity opt-ins. Keep these checks. |
| College leaderboard exclusion | Present | `collegeEligibleParticipants` gates college rankings/detail/partner metrics by confirmed adult + current event/college consent; invoked by the college ranking service methods. |
| Showcase/live exclusions | Partial | `getShowcaseSquads`, public result/presentation methods publish squad/project data. They do not consistently re-check a minor classification on already-published squad data. College sharing filter is not a general public-squad filter. No new exclusion is claimed here. |
| Public credentials | Partial | `generateVerifiableCredentials` skips minors and unconfirmed members. `getVerifiableCredentialById` allowlists public fields but does not re-check later minor classification on an already-issued credential. |
| Scanner approval gate | Partial | `checkInWithToken` blocks minor without `guardian_verified_in_person_at`; it does not consult approval history. Minor age button returns 409 even for a previously approved member. |
| Guardian ledger attribution | Partial | `ConsentEvent` supports `given_by` / `given_by_name`; minor migration adds columns. Existing SQL `record_consent_events` omits those columns and its original `current_consent` view does not expose the subsequently added columns. |
| Parent calls and phone reveal audit | Missing | No call/paper attempt table, phone-reveal table, script, required question check, refusal/no-answer history or two-attempt operational status. |

## M1 boundaries

Implement missing call approval and add transactional evidence to the existing paper/no-photo controls. Entry requires a real approval row, not just the legacy timestamp; old timestamp-only approvals require desk re-verification, with no fabricated backfill. Guardian decisions and ledger writes must commit together. Under-13 markers must remain ineligible. Do not rebuild existing age buttons, ledger, withdrawal or export consent gates.

Public credential lookup and squad showcase/live reclassification gaps are recorded above for later scope; M1 does not claim to resolve them. Preserve all existing minor exclusions. English only; the explicitly requested call-script legal-review marker is intentional.
