# Conduct rubric configuration — approval register

Status: **production scoring disabled**. This register corrects the prior claim that the original specification omitted allocations. The allocations below are approved original requirements supplied by the owner. It does not authorise a release or an application of migrations.

## Release gate

Marking and manual deadline processing require both an explicit `CONDUCT_SCORING_ENABLED=true` server setting and a reviewed, locked rubric. The default is disabled in staging and production. Do not enable the release flag until the corrected configuration is reviewed and locked.

## Approved original requirements

| Requirement                 | Approved source requirement                                                                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Detailed team base          | 100 points, allocated exactly as below                                                                                                                                                           |
| Detailed bonus              | Matching team colour/T-shirt: 2; helping others without being asked: 3; maximum additional bonus 5, separate from the 100-point base                                                             |
| Individual recognition      | 20 points, allocated across four individual criteria below; recognition only and excluded from team technical ranking                                                                            |
| Simple team base            | 60 points across six criteria below; Fair play is **not** a simple-profile category                                                                                                              |
| Team evaluation access      | Authorised organisers/admins only; no participant, judge, mentor, sponsor, volunteer or college access                                                                                           |
| Automatic scoring           | Submission-deadline rules remain idempotent and manually initiated; opening attendance remains an organiser-confirmed suggestion                                                                 |
| Behaviour deduction         | Start at 10, deduct 2 for each logged issue, with a floor of zero                                                                                                                                |
| Reasons/observations        | Use configured reason codes. The `other` reason requires a mandatory observation; the current implementation requires an observation for every deduction, which remains unchanged pending review |
| Expected rounds             | Criterion-specific `rounds_expected`; one round is the default. Use all three rounds only when explicitly required for that criterion in the approved event plan.                                |
| Default round labels        | Opening, Mid-event and Closing are proposed labels only; labels and per-criterion mapping must follow the approved event plan                                                                    |
| Combined score relationship | Read-only internal preview only: `technical × (1 − conduct weight) + normalised conduct × conduct weight`                                                                                        |

## Approved criterion allocations

### Detailed team — 100 base points

| Criterion                | Maximum | Category                 | Responsibility             | Expected rounds                                                 |
| ------------------------ | ------: | ------------------------ | -------------------------- | --------------------------------------------------------------- |
| Punctuality              |      15 | Punctuality              | Authorised organiser/admin | One by default; add explicit approved rounds only when required |
| Dress and ID             |      15 | Dress and ID             | Authorised organiser/admin | One by default; add explicit approved rounds only when required |
| Behaviour and respect    |      25 | Behaviour and respect    | Authorised organiser/admin | One by default; add explicit approved rounds only when required |
| Cleanliness and property |      15 | Cleanliness and property | Authorised organiser/admin | One by default; add explicit approved rounds only when required |
| Teamwork                 |      15 | Teamwork                 | Authorised organiser/admin | One by default; add explicit approved rounds only when required |
| Safety and rules         |      10 | Safety and rules         | Authorised organiser/admin | One by default; add explicit approved rounds only when required |
| Fair play                |       5 | Fair play                | Authorised organiser/admin | One by default; add explicit approved rounds only when required |
| **Total**                | **100** |                          |                            |                                                                 |

### Detailed bonus — maximum 5 additional points

| Criterion                          | Maximum | Category                    | Responsibility             | Expected rounds                                                 |
| ---------------------------------- | ------: | --------------------------- | -------------------------- | --------------------------------------------------------------- |
| Matching team colour/T-shirt       |       2 | Dress and ID                | Authorised organiser/admin | One by default; add explicit approved rounds only when required |
| Helping others without being asked |       3 | Teamwork                    | Authorised organiser/admin | One by default; add explicit approved rounds only when required |
| **Bonus maximum**                  |   **5** | Separate from detailed base |                            |                                                                 |

### Individual recognition — 20 points

| Criterion                 | Maximum | Category              | Responsibility             | Expected rounds                                                 |
| ------------------------- | ------: | --------------------- | -------------------------- | --------------------------------------------------------------- |
| Punctuality               |       5 | Punctuality           | Authorised organiser/admin | One by default; add explicit approved rounds only when required |
| ID and appropriate attire |       5 | Dress and ID          | Authorised organiser/admin | One by default; add explicit approved rounds only when required |
| Respectful conduct        |       5 | Behaviour and respect | Authorised organiser/admin | One by default; add explicit approved rounds only when required |
| Helpful and contributes   |       5 | Teamwork              | Authorised organiser/admin | One by default; add explicit approved rounds only when required |
| **Total**                 |  **20** | Recognition only      |                            |                                                                 |

### Simple team — 60 base points

| Criterion    | Maximum | Category                         | Responsibility             | Expected rounds                                                                                             |
| ------------ | ------: | -------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Punctuality  |      10 | Punctuality                      | Authorised organiser/admin | One by default; add explicit approved rounds only when required                                             |
| Dress and ID |      10 | Dress and ID                     | Authorised organiser/admin | One by default; add explicit approved rounds only when required                                             |
| Behaviour    |      10 | Behaviour and respect            | Authorised organiser/admin | One by default; add explicit approved rounds only when required; apply 10 − (2 × logged issues), floor zero |
| Cleanliness  |      10 | Cleanliness and property         | Authorised organiser/admin | One by default; add explicit approved rounds only when required                                             |
| Teamwork     |      10 | Teamwork                         | Authorised organiser/admin | One by default; add explicit approved rounds only when required                                             |
| Safety       |      10 | Safety and rules                 | Authorised organiser/admin | One by default; add explicit approved rounds only when required                                             |
| **Total**    |  **60** | Fair play intentionally excluded |                            |                                                                                                             |

## Independently verified source totals

| Profile                | Calculation                     |                Verified total |
| ---------------------- | ------------------------------- | ----------------------------: |
| Detailed base          | 15 + 15 + 25 + 15 + 15 + 10 + 5 |                           100 |
| Detailed bonus         | 2 + 3                           | 5 maximum, additional to base |
| Individual recognition | 5 + 5 + 5 + 5                   |                            20 |
| Simple base            | 10 + 10 + 10 + 10 + 10 + 10     |                            60 |

## Owner-approved implementation decisions

The owner approved the three corrections on this branch. The implementation now:

1. validates exactly six simple-profile categories and excludes Fair play from simple scoring;
2. stores `rounds_expected` on each item, defaults it to the first configured round, and calculates completion/averaging only over that item’s selected rounds; and
3. records each simple Behaviour incident as a unique incident reference with a mandatory reason and observation, deducting exactly 2 from the 10-point criterion and flooring the result at zero.

The rubric editor lets authorised organisers select expected rounds per item. It does not preselect any unsupported three-round mapping. An automatic late-submission rule on the incident criterion records a stable automatic incident reference; opening attendance remains an organiser-confirmed suggestion.

## Configuration approval record before release

| Field                  | Required decision/evidence                                                                |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| Criterion ID and label | Stable identifier and participant-neutral label matching the approved criterion above     |
| Profile/mode/maximum   | Exact source allocation and deduction/award/bonus treatment                               |
| Expected rounds        | Original criterion-specific mapping; do not substitute every global round                 |
| Responsible organisers | Named operational role/rota; no participant-facing access                                 |
| Reason code            | Approved code set; `other` requires an observation                                        |
| Automatic rule, if any | Submission deadline only: UTC deadline, reason code, owner and manual processing approval |
| Reviewer and date      | Owner approval and completed configuration review before lock and release-gate change     |

After marks exist, criteria, rounds and reason codes remain frozen. Because this project has no separate super-admin role, a controlled admin unlock records the reason and prior configuration; it never permits silent retrospective changes.
