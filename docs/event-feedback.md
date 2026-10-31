# Event and website feedback

The `/event-feedback` form collects event experiences, registration feedback, website issues, suggestions, and other comments. It is linked from the public footer and dashboard sidebar. Existing `/feedback?token=…` project feedback and judge feedback retain their existing behavior.

## Activation

1. Apply `supabase/migrations/20261031095515_event_feedback.sql` to the dedicated V2 Supabase database using the project's migration process.
2. Deploy the backend and frontend together. The existing production `RATE_LIMITER` binding is required; its configured limit applies at the edge (local development permits five submission requests per minute per client).
3. Sign in as an administrator and open **Feedback Inbox** (`/dashboard#admin/feedback`). Select **Open collection**. Collection defaults to closed.

No new environment variables or runtime dependencies are required. This change does not automatically migrate or deploy a remote environment.

## Submission and privacy

Category, rating (1–5), and a trimmed message (10–3000 characters) are required. Name and email are optional. Signed-in users can explicitly link their verified profile; otherwise their account is not attached, even when an Authorization header is present. Leaving name and email blank submits without identity information. Rate limiting still uses the existing network-level client identifier; feedback rows do not store IP addresses.

A client-generated submission UUID is reused after a failed network response. The database enforces uniqueness per edition. Identical retries return success; reusing a key with a different payload returns a conflict. The form prevents double clicks and preserves inputs when submission fails.

Public endpoints return availability and submission results only. Feedback rows and aggregate statistics are available through administrator-authenticated API routes. The database has RLS enabled and revokes direct access from `anon` and `authenticated`; the Worker service role can select, insert, and update. The aggregate function runs with invoker privileges and is restricted to the service role.

## Reviewing and exporting

The inbox shows an edition-wide response count, average, and rating distribution. Category, status, and rating filters apply to the paginated inbox and CSV export. Administrators can mark responses new, reviewing, or resolved and save private notes. CSV cells are quoted and protected against spreadsheet formula injection.

Exports retrieve all matching pages with a creation-time cutoff so newly submitted feedback does not shift the export. Reviews changed during an export may affect status-filtered results; use a quiet review window for a consistent operational export. This feature does not provide a respondent reply thread, attachments, notifications, or public reviews.

## Verification

- `pnpm test` — frontend and backend suites, including feedback validation, authorization, anonymous/profile sharing, retries, filtering, paging, and CSV escaping.
- `pnpm build` — backend type checking and static frontend build.
- `backend/test/event-feedback-db.test.mjs` — applies the migration in a uniquely named disposable local PostgreSQL database and verifies constraints and role permissions. Requires PostgreSQL on `/tmp` and local Supabase test roles; skips when unavailable. It never connects to a linked Supabase project.

## Administrator settings guide

Open **Content & communication → Feedback Inbox** in the dashboard. The collection panel at the top shows the current setting and includes an expandable **Feedback settings guide**.

| Control | What it does | When to use it |
| --- | --- | --- |
| Open collection | Allows new event and website feedback submissions immediately. | When you are ready to receive attendee feedback. |
| Close collection | Stops new submissions while preserving existing responses and reviews. | At the end of your feedback period, or while pausing collection. |
| View form | Opens the attendee form in a new tab. | To check availability or copy the public page URL for sharing. |
| Category, Status, Rating | Filters the response list and CSV export together. | To focus on a particular concern or review queue. |
| Clear filters | Returns to all responses on the first page. | When no responses match or you want the complete inbox. |
| Refresh | Retrieves the latest responses and summary. | To check for submissions received since opening the inbox. |
| Export matching CSV | Downloads every matching response across all pages, including contact details and internal notes. | For private reporting and follow-up by authorized administrators. |

The total, average rating, and rating distribution always cover the current edition, even when the response list is filtered. The list shows newest submissions first and displays the current range and matching count.

### Reviewing a response

1. Read the message, rating, category, timestamp (IST), and any voluntarily shared contact details.
2. Expand **Review response**. Set **Review status** to **Reviewing** when someone is investigating or **Resolved** when the issue has been addressed. **New** means it still needs triage.
3. Add **Internal notes** to record an action, owner, or resolution. These notes are private and do not send an email or notification to the attendee.
4. Select **Save review**. The button is enabled only after a change. A success message confirms the save; failed saves retain your edits so you can retry.

Unsaved drafts survive filters and refreshes within the inbox. They are not stored until you save and are lost when leaving or reloading the page. Save before navigating away. An email-only response is labeled **Contact provided**, rather than Anonymous.

### Troubleshooting

| Symptom | Action |
| --- | --- |
| The form says collection is closed | Open collection in the inbox, then reload the form. Opening project feedback elsewhere does not open event feedback. |
| No responses appear | Clear filters. If the inbox is still empty, open collection and share the form; closing collection does not delete responses. |
| Inbox or summary cannot load after deployment | Confirm that the feedback migration was applied to the same dedicated V2 database used by the Worker, and that frontend and backend deployments match. Then retry loading. |
| Opening or closing collection fails | Retry the setting action. The displayed collection state changes only after a successful API response. |
| Export fails | Retry **Export matching CSV**. Responses remain available for review; a failed export does not change collection settings. |
| A visitor sees too many requests | Wait for the request limit to reset before retrying. Do not repeatedly click Send feedback. |

These controls govern event and website feedback. Project feedback availability, project review links, and judge feedback release remain separate workflows.
