# Conduct migration reconciliation report

Date: 2026-11-02. Scope: all eight local DPDP branches only. No remote branch was fetched, no linked database migration was listed successfully, and no historical migration was edited.

## Evidence

The file `20261101150206_dpdp_privacy_leaks.sql` has the same timestamp/name but two contents:

| SHA-256 | Branches | Behaviour |
| --- | --- | --- |
| `5710221e00892d0a5c5bee294e8e20810d876e0484be79610c9f7b7aa11551a8` | `dpdp-conduct-scoring`, `dpdp-consent`, `dpdp-final`, `dpdp-minors`, `dpdp-minors-final`, `dpdp-paper-guardian`, `dpdp-ui-fix` | Approving a college contact change updates approved contact/logo fields and `updated_at`; it leaves `partner_status` unchanged. |
| `e972cb9e9770713910463341ef32c38b63981ffa440e009d7a257a184740bcff` | `dpdp-leaks-only` | The same approval also sets `partner_status = 'interested'`. |

The only source diff is that additional `partner_status` assignment. The standard variant is the reconciliation candidate because it avoids changing a partner-lifecycle field as a side effect of a contact update. This is a repository recommendation, not a statement about remote database state.

## Remote-state limitation

An earlier `supabase migration list --linked` attempt returned 403 for the available account. That restriction remains in force. This task did not retry through another account, alter credentials, bypass the restriction, or infer remote applied state from local files.

Because Supabase migration history normally stores the version/name rather than a source hash, a database can report this timestamp as applied without revealing which body was used. Database function definition must be compared during an authorised staging investigation.

## Safe staging sequence

1. An authorised owner obtains a backup/clone and runs `supabase migration list --linked`; save the output with the release evidence. Resolve missing/extra versions before applying anything.
2. Create a disposable staging clone with the same migration history. Inspect the deployed `review_college_contact_request` function definition (or the equivalent function created by the historical migration) and compare its update branch to the two hashes above.
3. If the deployed function has the `partner_status = 'interested'` side effect and the owner confirms the standard lifecycle behaviour, create a **new forward-only repair migration**. It must replace only that function branch and include a regression assertion that approving a contact change does not alter partner status. Do not rename, edit or reapply `20261101150206_dpdp_privacy_leaks.sql`.
4. If the deployed function already matches the standard variant, record that finding; no historical repair migration is needed.
5. Apply the selected, ordered branch chain to disposable staging only. For this conduct branch, the pending conduct files are ordered: `20261102154953_confidential_conduct.sql`, `20261102155627_conduct_audit_retention_hardening.sql`, `20261102155816_conduct_consent_notice_v2.sql`, `20261102160145_conduct_automatic_retry_guards.sql`, then `20261102161140_conduct_controlled_unlock.sql`.
6. Run the full migration replay and role/privilege, consent-notice, correction, automatic-idempotency and unlock-audit tests. Confirm participant/public/sponsor/college responses cannot read conduct data.
7. Review the staging evidence with the owner. Only after separate approval may a production migration plan be considered. This task stops before that point.

See `conduct-migration-inventory.md` for the complete local timestamp inventory. This report does not assume a remote migration state.
