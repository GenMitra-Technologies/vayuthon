# Conduct rubric configuration — approval register

Status: **production scoring disabled**. This document records the implemented requirements and the configuration decisions still awaiting owner approval. It is not a production scoring sheet and does not authorise a release.

## Release gate

Marking and manual deadline processing require both of the following:

1. An authorised release operator explicitly sets `CONDUCT_SCORING_ENABLED=true` in the relevant server environment.
2. An organiser has entered, reviewed and locked a valid rubric for that edition.

The default is disabled in staging and production. An empty rubric cannot be locked, and an unlocked rubric cannot accept marks. Do not set the release flag until this register's unapproved allocations are replaced with owner-approved values and that configuration has been independently reviewed.

## Approved requirements

| Requirement | Status |
| --- | --- |
| Detailed team profile base maximum | Approved: 100 points |
| Simple team profile base maximum | Approved: 60 points |
| Individual recognition maximum | Approved: 20 points |
| Detailed-only bonus maximum | Approved: 5 points; excluded from the 100-point base |
| Team criteria coverage | Approved: detailed and simple profiles each cover every category below |
| Expected rounds | Approved: three expected rounds minimum; custom rounds allowed |
| Default round labels | Proposed only: Opening, Mid-event, Closing |
| Team category scoring responsibility | Authorised organisers/admins only; no participant, judge, mentor, sponsor, volunteer or college access |
| Individual recognition responsibility | Authorised organisers/admins only; organiser review, never automatic award issuance |
| Technical score relationship | Approved: read-only internal preview only: `technical × (1 − conduct weight) + normalised conduct × conduct weight` |

## Criterion register

Exact per-criterion maximums are **unapproved**. The application deliberately starts with no rubric items and no reason codes. Each approved item must state its profile, mode (award/deduct/bonus), maximum, expected-round applicability, responsibility and, where automatic, its reason code and UTC deadline.

| Criterion category | Detailed max | Simple max | Individual max | Expected rounds | Scoring responsibility | Approval state |
| --- | ---: | ---: | ---: | --- | --- | --- |
| Punctuality | Unapproved | Unapproved | N/A unless explicitly approved | Three expected/custom rounds | Authorised organiser/admin | Category approved; allocation unapproved |
| Dress and ID | Unapproved | Unapproved | N/A unless explicitly approved | Three expected/custom rounds | Authorised organiser/admin | Category approved; allocation unapproved |
| Behaviour and respect | Unapproved | Unapproved | N/A unless explicitly approved | Three expected/custom rounds | Authorised organiser/admin | Category approved; allocation unapproved |
| Cleanliness and property | Unapproved | Unapproved | N/A unless explicitly approved | Three expected/custom rounds | Authorised organiser/admin | Category approved; allocation unapproved |
| Teamwork | Unapproved | Unapproved | Up to 20 across all individual criteria | Three expected/custom rounds | Authorised organiser/admin | Category approved; allocation unapproved |
| Safety and rules | Unapproved | Unapproved | N/A unless explicitly approved | Three expected/custom rounds | Authorised organiser/admin | Category approved; allocation unapproved |
| Fair play | Unapproved | Unapproved | N/A unless explicitly approved | Three expected/custom rounds | Authorised organiser/admin | Category approved; allocation unapproved |

The detailed non-bonus rows must total exactly 100. The simple non-bonus rows must total exactly 60. All individual non-bonus rows together must total exactly 20. Detailed bonus rows may total no more than 5. These are validation rules, not allocations.

## Proposed test-only allocation example — not approved

The automated test fixture uses the following deliberately artificial values to exercise validation. They are not seeded, displayed as defaults, or authorised for production:

| Profile | Fixture-only allocation |
| --- | --- |
| Detailed | Punctuality 40; each other team category 10; total 100 |
| Simple | Punctuality 30; each other team category 5; total 60 |
| Individual | Teamwork recognition 20 |
| Detailed bonus | Exceptional contribution under Teamwork, maximum 5 |

## Configuration approval record to complete before release

For each approved item, retain the signed/recorded decision outside the participant interface:

| Field | Required decision |
| --- | --- |
| Criterion ID and label | Stable identifier and participant-neutral label |
| Category/profile/mode | One approved category, profile and scoring mode |
| Maximum and total check | Exact maximum; profile total validation result |
| Rounds | Which of the expected/custom rounds apply; all are equally averaged by the current implementation |
| Responsible organisers | Named operational role/rota; no participant-facing access |
| Deduction reason code | Required for every deduction; required observation rule retained |
| Automatic rule, if any | Submission deadline only: UTC deadline, reason code, owner and manual processing approval |
| Reviewer and date | Owner approval before configuration lock and release flag change |

After marks exist, criteria, rounds and reason codes are frozen. Only the read-only preview weight can change. A controlled super-admin unlock records the reason and prior configuration but does not permit silent retrospective criterion changes.
