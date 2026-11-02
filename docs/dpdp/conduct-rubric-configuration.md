# Conduct rubric configuration — approval register

Status: **production scoring disabled**. This register corrects the prior claim that the original specification omitted allocations. The allocations below are approved original requirements supplied by the owner. It does not authorise a release or an application of migrations.

## Release gate

Marking and manual deadline processing require both an explicit `CONDUCT_SCORING_ENABLED=true` server setting and a reviewed, locked rubric. The default is disabled in staging and production. Do not enable the release flag until the implementation discrepancies in this register are resolved and the corrected configuration is reviewed and locked.

## Approved original requirements

| Requirement | Approved source requirement |
| --- | --- |
| Detailed team base | 100 points, allocated exactly as below |
| Detailed bonus | Matching team colour/T-shirt: 2; helping others without being asked: 3; maximum additional bonus 5, separate from the 100-point base |
| Individual recognition | 20 points, allocated across four individual criteria below; recognition only and excluded from team technical ranking |
| Simple team base | 60 points across six criteria below; Fair play is **not** a simple-profile category |
| Team evaluation access | Authorised organisers/admins only; no participant, judge, mentor, sponsor, volunteer or college access |
| Automatic scoring | Submission-deadline rules remain idempotent and manually initiated; opening attendance remains an organiser-confirmed suggestion |
| Behaviour deduction | Start at 10, deduct 2 for each logged issue, with a floor of zero |
| Reasons/observations | Use configured reason codes. The `other` reason requires a mandatory observation; the current implementation requires an observation for every deduction, which remains unchanged pending review |
| Expected rounds | Criterion-specific expected rounds from the original C0–C6 specification; do not impose three assessments on every criterion |
| Default round labels | Opening, Mid-event and Closing are proposed labels only; labels and per-criterion mapping must follow the approved event plan |
| Combined score relationship | Read-only internal preview only: `technical × (1 − conduct weight) + normalised conduct × conduct weight` |

## Approved criterion allocations

### Detailed team — 100 base points

| Criterion | Maximum | Category | Responsibility | Expected rounds |
| --- | ---: | --- | --- | --- |
| Punctuality | 15 | Punctuality | Authorised organiser/admin | Criterion-specific source mapping |
| Dress and ID | 15 | Dress and ID | Authorised organiser/admin | Criterion-specific source mapping |
| Behaviour and respect | 25 | Behaviour and respect | Authorised organiser/admin | Criterion-specific source mapping |
| Cleanliness and property | 15 | Cleanliness and property | Authorised organiser/admin | Criterion-specific source mapping |
| Teamwork | 15 | Teamwork | Authorised organiser/admin | Criterion-specific source mapping |
| Safety and rules | 10 | Safety and rules | Authorised organiser/admin | Criterion-specific source mapping |
| Fair play | 5 | Fair play | Authorised organiser/admin | Criterion-specific source mapping |
| **Total** | **100** |  |  |  |

### Detailed bonus — maximum 5 additional points

| Criterion | Maximum | Category | Responsibility | Expected rounds |
| --- | ---: | --- | --- | --- |
| Matching team colour/T-shirt | 2 | Dress and ID | Authorised organiser/admin | Criterion-specific source mapping |
| Helping others without being asked | 3 | Teamwork | Authorised organiser/admin | Criterion-specific source mapping |
| **Bonus maximum** | **5** | Separate from detailed base |  |  |

### Individual recognition — 20 points

| Criterion | Maximum | Category | Responsibility | Expected rounds |
| --- | ---: | --- | --- | --- |
| Punctuality | 5 | Punctuality | Authorised organiser/admin | Criterion-specific source mapping |
| ID and appropriate attire | 5 | Dress and ID | Authorised organiser/admin | Criterion-specific source mapping |
| Respectful conduct | 5 | Behaviour and respect | Authorised organiser/admin | Criterion-specific source mapping |
| Helpful and contributes | 5 | Teamwork | Authorised organiser/admin | Criterion-specific source mapping |
| **Total** | **20** | Recognition only |  |  |

### Simple team — 60 base points

| Criterion | Maximum | Category | Responsibility | Expected rounds |
| --- | ---: | --- | --- | --- |
| Punctuality | 10 | Punctuality | Authorised organiser/admin | Criterion-specific source mapping |
| Dress and ID | 10 | Dress and ID | Authorised organiser/admin | Criterion-specific source mapping |
| Behaviour | 10 | Behaviour and respect | Authorised organiser/admin | Criterion-specific source mapping; apply 10 − (2 × logged issues), floor zero |
| Cleanliness | 10 | Cleanliness and property | Authorised organiser/admin | Criterion-specific source mapping |
| Teamwork | 10 | Teamwork | Authorised organiser/admin | Criterion-specific source mapping |
| Safety | 10 | Safety and rules | Authorised organiser/admin | Criterion-specific source mapping |
| **Total** | **60** | Fair play intentionally excluded |  |  |

## Independently verified source totals

| Profile | Calculation | Verified total |
| --- | --- | ---: |
| Detailed base | 15 + 15 + 25 + 15 + 15 + 10 + 5 | 100 |
| Detailed bonus | 2 + 3 | 5 maximum, additional to base |
| Individual recognition | 5 + 5 + 5 + 5 | 20 |
| Simple base | 10 + 10 + 10 + 10 + 10 + 10 | 60 |

## Implementation discrepancies — no scoring behaviour changed in this correction

The corrected source configuration cannot currently be entered exactly. These implementation defects/decisions require owner approval before a code or migration change:

| Source requirement | Current behaviour | Required approved correction |
| --- | --- | --- |
| Simple profile has six categories and excludes Fair play | `configSchema` requires all seven categories for both team profiles | Permit the six approved simple categories while retaining all seven for detailed |
| Criteria have their own expected rounds | One global minimum-three round list applies to every item; missing/average calculations use every global round | Add per-item expected-round applicability and calculate only for each item’s approved rounds |
| Behaviour starts at 10 and deducts 2 per logged issue | The UI accepts an arbitrary deduction amount up to the item maximum | Represent/validate logged issue count or the exact two-point step without changing the approved 10-point maximum |

The active validation fixture is not a production default and is not evidence that the source configuration is supported. No allocation or round mapping has been invented here. The specific expected-round assignment for each criterion is not present in the accessible revised attachment; it must be copied from the original C0–C6 source when the owner authorises the implementation correction.

## Configuration approval record before release

| Field | Required decision/evidence |
| --- | --- |
| Criterion ID and label | Stable identifier and participant-neutral label matching the approved criterion above |
| Profile/mode/maximum | Exact source allocation and deduction/award/bonus treatment |
| Expected rounds | Original criterion-specific mapping; do not substitute every global round |
| Responsible organisers | Named operational role/rota; no participant-facing access |
| Reason code | Approved code set; `other` requires an observation |
| Automatic rule, if any | Submission deadline only: UTC deadline, reason code, owner and manual processing approval |
| Reviewer and date | Owner approval after discrepancies are resolved, before lock and release-gate change |

After marks exist, criteria, rounds and reason codes remain frozen. A controlled super-admin unlock records the reason and prior configuration; it never permits silent retrospective changes.
