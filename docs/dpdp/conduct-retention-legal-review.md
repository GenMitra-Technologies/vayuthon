# Conduct retention — legal review register

Status: implementation record for legal/owner review; not legal advice and not a retention authorisation. Conduct scoring applies equally regardless of age. Visibility is organiser-only in every case.

## Adult records

Current state: there is **no approved automatic adult conduct-retention period**. The application does not schedule or run adult purge work.

Legal/owner decision required before release:

| Decision | Required outcome |
| --- | --- |
| Purpose and lawful basis | Document event-operation, safeguarding and dispute/audit purpose separately from rankings or promotion |
| Retention period | Set a fixed adult record period and event-based start date, including any legitimate legal-hold exception |
| Review/deletion owner | Name the authorised organisation role and review cadence |
| Export copies | Define organiser device, sponsor/college recipient and deletion-confirmation process; conduct data must not be exported to sponsors or colleges |
| Notice wording | Legal approval of transparent privacy notice wording without disclosing confidential scores/formulas |

Until approved, do not invent a duration or run a deletion process. Preserve access restrictions and correction audit chronology.

## Minor and under-13-linked records

Current implementation: the existing minor model supplies `minor_data_delete_after`. The owner-run `purge-conduct-data.sql` targets expired minor/under-13-linked conduct records before `purge-minor-data.sql`.

The redaction procedure retains de-identified chronology and numeric score evidence but removes or redacts team/participant links, observations, actor details and original audit payloads. It is dry-run/review driven; it is not scheduled and has not been executed by this task.

Legal/owner decision required before release:

| Decision | Required outcome |
| --- | --- |
| Minor retention trigger | Confirm the source of `minor_data_delete_after`, including event end/date calculation and guardian/paper-approval interactions |
| Under-13 treatment | Confirm whether a shorter or separate retention requirement applies |
| Safeguarding/legal hold | Define a documented, access-controlled exception process; do not silently retain identified data past the deadline |
| Redaction sufficiency | Legal review of whether retained de-identified score chronology/audit metadata remains necessary and non-identifying |
| Execution authority | Named owner reviews dry-run counts and signs off before any redaction script is run |

## Leakage controls confirmed in code and tests

Conduct settings, marks, reason codes and audit records are private tables with RLS and no anon/authenticated grants. They are read only through organiser-admin routes and server credentials. The following surfaces have no conduct join or projection and are covered by regression checks using a private sentinel:

| Surface | Control |
| --- | --- |
| Participant/team APIs | Overview, team, my-team and presentation-result responses exclude conduct fields |
| Public pages/APIs | Public config, leaderboard, sponsor content, college search and partner wall do not include internal conduct records |
| Sponsor export | Consent-filtered sponsor directory is built from participant/profile fields, not conduct tables |
| College portal/college metrics | Isolated college dashboard and leaderboard calculations use eligibility/registration fields, not conduct tables; no conduct export exists |
| Internal CSV | The only conduct CSV is a no-store organiser-admin export; it remains confidential and neutralises CSV formulas |

Before release, repeat API response scans with an inserted staging sentinel for the college portal as well as public/sponsor paths, and retain the results with the release evidence.
