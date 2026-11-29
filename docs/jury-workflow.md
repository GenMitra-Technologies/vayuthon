# Jury rounds and winners

Open **Dashboard → Judging & Finale → Jury Rounds & Winners** (`/dashboard#admin/deliberation`). The screen includes a guide, round states, scores, finalist selection, final-panel selection, winner confirmation, publication, and decision history.

## The event process

1. **Floor evaluation:** judges visit assigned teams. Every judge uses the same four-part rubric, each criterion out of 25. Draft scorecards do not count. The submitted totals are averaged out of 100.
2. **Confirm finalists:** close floor evaluation, choose a shortlist, and record why those teams advance. The suggested count starts at ten; it is only a convenience, not a fixed event rule. At least three finalists are required for a three-place podium. Each selected team must have the configured number of submitted floor reviews.
3. **Final jury:** choose a shared panel of at least two judges and open the final. Every panel member receives every finalist with a fresh scorecard. Every selected final judge must review every finalist before winners can be confirmed.
4. **Deliberate if needed:** close final judging, then optionally start a discussion session for up to ten leading finalists. Panel recommendations and rationales are recorded separately from numeric marks. They do not add points or automatically select a winner.
5. **Confirm and lock winners:** choose distinct teams and prizes for ranks 1, 2, and 3, and record the decision reason. Explain any tie resolution or departure from the score ranking. If a deliberation is active, this same transaction certifies it and locks the podium. A failed certification does not leave a partial podium lock.
6. **Publish:** publish locked winners when ready for the public announcement. Before publication, winner confirmation remains private. Release judge feedback separately after publication, using **Release judge feedback** in the same workflow screen.

**Final-round marks alone determine the score ranking. Floor marks never contribute to the final average. Audience Choice, project visitor feedback, and general event feedback remain separate.**

## The judge scorecard

Open **Table judging** and choose an assigned team from the compact list (or the team selector on a phone). One scorecard shows the project context, four scores, and three written-feedback fields together. There are no preset feedback buttons: judges write their own observations, improvements, and next steps for the project's actual domain.

New scores start blank. Use **Save draft** for an incomplete review, or complete all four scores and all three feedback fields and select **Submit evaluation**. A successful submission stays visible with a **Next pending team** action. Errors appear in the scorecard and preserve the inputs for retry. Corrections require a written reason.

Unsaved edits stay with their own team and round when switching teams, refreshing the queue, or moving between dashboard sections. They remain in the current dashboard session only; use **Save draft** before closing or reloading the browser. They are not carried into a fresh final-round scorecard. Private notes are separate from the feedback later released to teams.

## Squad project reports

After judging closes, an organizer opens **Submission Review → Project reports** and selects **Generate drafts**. An eligible project with a submitted scorecard is assigned to one of its judges. The assignment prefers final-round scorecards, then floor scorecards, then earlier scorecards. Projects without a submitted scorecard remain unassigned.

Judges open **Project report feedback** from their dashboard overview. Their own scorecard prefills the three feedback fields. The assigned judge can see the submitted comments for that project and consolidates them into one set of feedback. Submitting makes the report ready for organizer approval. Organizers can review the evidence and squad preview, edit and save submitted feedback, then approve and publish the report. The report history records both judge submissions and organizer edits.

Apply `20261129140000_judge_authored_project_reports.sql` before deploying the matching backend and frontend. On an existing edition, select **Generate drafts** again to assign judges to eligible existing drafts. Previously approved and published reports keep their current state.

## Settings and judging rules

| Setting | Behavior |
| --- | --- |
| Reviews required | Minimum 2, maximum 10 per round. A floor finalist needs this many submitted floor reviews. A final panel must contain at least this many judges. |
| Final panel | Every selected judge must score every finalist. Floor team assignments and physical presentation-stage panels do not replace this final panel. |
| Generalist qualification | Off by default. Without it, finalists need the configured number of matching domain-expert final reviews. Enable it explicitly when your independent shared panel intentionally judges across project domains, and explain the policy in the action reason. |
| Finalist count | Organizer choice, with a minimum of three. Suggested selection uses floor averages and completed review counts. Check ties and incomplete coverage before confirming. |
| Decision reason | Required for opening, closing, reopening, selecting finalists, locking winners, starting deliberation, and publishing. It is saved with the actor and time. |
| Correction reason | A submitted scorecard can be corrected while its round is open, but requires a reason. The old scorecard and new values are saved atomically in correction history. |

The four rubric criteria are innovation, technical depth/execution, working live demonstration, and real-world impact. Ties compare those criteria in that order after total score. Unresolved ties require an organizer decision with a reason. There is no automatic judge-severity adjustment in this workflow; a shared final panel provides a consistent comparison.

## Closing and reopening

- Closing a round blocks **all** new scorecards and edits for that round, including drafts. Changing the general event phase does not reopen it.
- Reopening floor evaluation clears the confirmed shortlist. You must select finalists again after closing floor evaluation.
- Floor evaluation cannot reopen once final judging starts.
- Final evaluation can reopen before deliberation or winner locking. Once deliberation starts, scorecards stay closed so the panel discusses a stable set of marks.
- Locking the winners prevents round changes and score changes. Published winners cannot be re-locked or silently replaced.
- A correction after locking/publication is deliberately not provided here. It requires a separately reviewed event correction procedure rather than reopening a completed event.

A judge's browser sends the round ID with every scorecard. Stale-round requests are rejected, and changing rounds dismisses an old score editor. Existing draft and submitted scorecards in other rounds are never overwritten by a new final-round card.

## Existing data and deployment

### If SQL Editor reports “relation jury_rounds already exists”

An earlier jury installation is already present. The `20261031103204_independent_jury_rounds.sql` file is a one-time installer and must not be rerun against that installation.

Open **`supabase/migrations/20261031163301_upgrade_existing_jury_rounds.sql`** and run that **entire file** in the dedicated V2 project's SQL Editor instead. It upgrades the existing tables and functions, adds missing revision tracking, and preserves scorecard round IDs, round states, finalists, podium locks, and audit history. Only scorecards with no round ID are classified as legacy. It can also install the jury schema on a fresh V2 database and can be repeated without resetting judging data.

This is a forward migration. For CLI-managed deployments where the original migration is already recorded, apply the new migration through the normal migration workflow. For a fresh CLI-managed database, apply both migrations in timestamp order. The upgrade is transactional; incompatible schemas cause it to roll back rather than silently replacing data.


For a fresh CLI-managed installation, apply both jury migrations in timestamp order to the dedicated V2 project **before** deploying this backend and frontend together. For an existing installation or manual SQL Editor recovery, use the upgrade file described above. The previous event feedback migration remains a separate change. No migrations or deployments are performed automatically by this implementation.

Existing scorecards are assigned to a closed, read-only **legacy** round. Their original floor/final identity is not guessed. They are excluded from the new floor and final rankings; submitted legacy totals are visible in the workflow's legacy section. Existing historical podium locks remain intact and prevent starting a second competition for that edition.

Presentation stages continue to represent physical rooms and live presenters. A judging round represents the competition step. They are different concepts: the same room can host floor presentations and the final without merging their marks.

## Integrity and verification

The database enforces a unique scorecard per team, judge, and round, with a matching event edition. Score writes validate the open round, judge/team eligibility, assignments or final-panel membership, conflicts, and complete submitted feedback. Round transitions, score writes, and deliberation votes coordinate on the event row lock to prevent a late write racing a round close or winner confirmation. Podium confirmation also checks that the final round has not changed since its score snapshot was prepared.

New round and finalist tables and decision history use RLS and are accessible through the Worker service role only. Direct anonymous/authenticated access to evaluations, votes, deliberations, and podium locks is revoked. The administration API still requires verified administrator authorization; judge operations use the verified judge's identity.

Run `pnpm test` and `pnpm build`. The jury database test replays all migrations into a disposable local PostgreSQL database and verifies legacy preservation, round separation, authorization, atomic corrections, a score-write/round-close race, invalid finalist/panel selections, atomic certification/locking, and separate publication. It never uses linked Supabase credentials. A local PostgreSQL instance and the local Supabase test roles are required.
