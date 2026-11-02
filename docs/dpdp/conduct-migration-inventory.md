# DPDP migration inventory

Read-only linked inspection attempted with `supabase migration list --linked` on 2026-11-02. It failed while initialising the login role: account privileges were insufficient (403). Remote applied state is therefore UNKNOWN. No migration was applied to a linked database. The owner must rerun this command with authorised credentials before any release.

This is the union of migration files from every local `dpdp*` branch, sorted by timestamp. Common ancestors are included. Branch variants must be reconciled before running any migration; do not blindly apply every branch.

| Migration | Present on branches | Content variants |
| --- | --- | --- |
| `20261016000001_initial_schema.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261016000002_seed_data.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261019000001_auth_and_roles.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261020000001_content_management.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261020184307_role_assignments_and_stage_gates.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021040705_spot_registration_payment_options.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021042908_payment_collection_and_project_feedback.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021043453_visitor_payment_configuration.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021051337_public_event_identifiers.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021054643_visitor_registration_availability.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021055729_visitor_verification.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021062808_coordinator_operations.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021065458_coordinator_task_queue.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021074245_rebalance_2026_schedule.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021091544_coordinator_capabilities.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021114031_approved_content_corrections.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021120242_revert_approved_content_corrections.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021124523_seed_2026_guidelines.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021153000_public_checkout_configuration.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021182121_harden_database_access_controls.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021182232_optimize_rls_policy_evaluation.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021182317_remove_dormant_direct_team_policy.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021191054_sponsor_placeholder_display_option.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261021191552_participant_sponsor_zone.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261023102500_presentation_peer_ranking.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261023114500_multi_stage_jury.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261023133000_domain_matched_judging_and_feedback.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261025111000_mentor_dispatch_redemptions_showcase_credentials_deliberation.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261025210000_wifi_and_roster_self_service.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261026010000_normalize_invited_captain_roles.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261026020000_restore_public_inquiries.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261026030000_event_live_stream_fields.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261026040000_sponsor_talent_sharing_opt_in.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261027000000_college_leaderboard.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261027010000_partner_college_recognition.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261030230000_student_future_plans_and_consent.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261031095515_event_feedback.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261031103204_independent_jury_rounds.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261031163301_upgrade_existing_jury_rounds.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261031182651_event_feedback_multi_category_ratings.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261101074323_relevant_event_feedback_rating_categories.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261101150206_dpdp_privacy_leaks.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-leaks-only, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 2 |
| `20261101150503_dpdp_consent_events.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261101150928_dpdp_member_confirmation.sql` | dpdp-conduct-scoring, dpdp-consent, dpdp-final, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261101151500_dpdp_minors_model.sql` | dpdp-conduct-scoring, dpdp-final, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261101152000_dpdp_minors_registration.sql` | dpdp-conduct-scoring, dpdp-final, dpdp-minors, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261101153000_dpdp_paper_guardian.sql` | dpdp-conduct-scoring, dpdp-final, dpdp-minors-final, dpdp-paper-guardian, dpdp-ui-fix | 1 |
| `20261101181548_dpdp_member_modal_consent.sql` | dpdp-conduct-scoring, dpdp-final, dpdp-minors-final, dpdp-ui-fix | 1 |
| `20261101192555_minor_guardian_calls.sql` | dpdp-conduct-scoring, dpdp-minors-final | 1 |
| `20261102154953_confidential_conduct.sql` | dpdp-conduct-scoring | 1 |
| `20261102155627_conduct_audit_retention_hardening.sql` | dpdp-conduct-scoring | 1 |
| `20261102155816_conduct_consent_notice_v2.sql` | dpdp-conduct-scoring | 1 |
| `20261102160145_conduct_automatic_retry_guards.sql` | dpdp-conduct-scoring | 1 |

## Conflicts

- `supabase/migrations/20261101150206_dpdp_privacy_leaks.sql` has different content across branches; reconcile before deployment.
