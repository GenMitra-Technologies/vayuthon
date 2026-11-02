# Conduct automatic deadline processing — organiser runbook

Status: manual, organiser-initiated workflow. There is no cron job or unattended scoring process.

## Preconditions

1. Production/staging scoring remains disabled unless the release owner has explicitly enabled `CONDUCT_SCORING_ENABLED=true` after rubric approval.
2. The edition's rubric is reviewed and locked.
3. Each deadline item is a team deduction with a configured UTC `triggerAt` value and approved reason code.
4. The organiser verifies the source submission timestamps and the intended event edition before selecting **Apply submission deadline rules**.

## Procedure

1. Open Dashboard → Admin → Conduct Evaluation → Evaluate.
2. Review the visible deadline suggestions: team, criterion, configured deadline, reason code and proposed deduction. Do not use this operation to infer whether a team should receive an exception.
3. Obtain any required event lead confirmation for late/exempt submissions.
4. Select **Apply submission deadline rules** once. The server serialises each write against the current rubric revision.
5. Reload Mark history and confirm the expected number of active `submission_deadline` marks and the audited actor/time. Resolve factual mistakes only with void-and-replace correction and a reason.

## Duplicate safety and retry behaviour

Each automatic mark has an idempotency key composed from the edition, team, criterion and round. The service/database checks this key while holding the rubric-settings row lock. A repeated click, retry or concurrent request returns the first mark instead of inserting another. A stable submission ID separately protects normal offline/retry writes.

If the rubric revision changes while processing, the operation fails rather than writing against a different rubric. Reload and re-review; do not bypass the revision check.

## Opening attendance: suggestion only

Opening attendance is never included by **Apply submission deadline rules**. A check-in timestamp can create a visible `opening_attendance` suggestion, but an authorised organiser must choose it, review the factual circumstances, select the configured reason and actively confirm the individual mark. It remains subject to the same lock, scoring gate, audit and correction controls.

## Do not proceed when

- allocations or reason codes are not approved;
- the rubric is unlocked or has changed since review;
- the environment release gate is disabled;
- source timestamps are incomplete, disputed or from a different edition; or
- an exception/waiver decision has not been documented by the event lead.

No participant-facing score, deduction, formula, rank or appeal action is created by this workflow.
