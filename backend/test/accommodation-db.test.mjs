import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

test('accommodation SQL enforces payment, roster size, privacy, and one request per squad', (t) => {
  const db = `vayuthon_accommodation_${process.pid}`;
  const pg = (command, args = [], input) => execFileSync(command, ['-h', '/tmp', ...args], {
    input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
  const sql = (input) => pg('psql', ['-X', '-d', db, '-v', 'ON_ERROR_STOP=1', '-qAt'], input);
  const rejects = (statement, message) => assert.throws(() => sql(statement), (error) => message.test(error.stderr));
  try {
    pg('createdb', [db]);
  } catch {
    t.skip('Local PostgreSQL unavailable');
    return;
  }
  try {
    sql(`
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb DEFAULT '{}',
        raw_app_meta_data jsonb DEFAULT '{}', created_at timestamptz DEFAULT now());
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
      CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT 'service_role'::text $$;
    `);
    const directory = new URL('../../supabase/migrations/', import.meta.url);
    for (const file of readdirSync(directory).filter((file) => file.endsWith('.sql')).sort()) {
      sql(readFileSync(new URL(file, directory), 'utf8'));
    }
    const id = crypto.randomUUID();
    sql(`INSERT INTO teams(id, edition_slug, team_name, problem_statement_title, captain_name, captain_email, captain_phone, registration_plan)
      VALUES ('${id}', '2026', 'Accommodation test', 'Test problem', 'Captain', 'stay@example.test', '9876543210', 'team_pass');
      INSERT INTO participants(team_id, edition_slug, name, email, phone, college, degree, graduation_year, is_captain)
      VALUES ('${id}', '2026', 'Captain', 'stay@example.test', '9876543210', 'College', 'BTech', 2027, true);`);
    const submit = (origin, places) =>
      `SET ROLE service_role; SELECT origin, status FROM request_squad_accommodation('${id}', '2026', '${origin}', ${places});`;

    rejects(submit('Hyderabad', 1), /require a paid squad/);
    sql(`UPDATE teams SET status = 'confirmed', amount_paid = 0 WHERE id = '${id}';`);
    rejects(submit('Hyderabad', 1), /require a paid squad/);
    sql(`UPDATE teams SET amount_paid = 499 WHERE id = '${id}';`);
    rejects(submit('Hyderabad', 2), /cannot exceed the squad roster/);
    sql(`UPDATE event_config SET team_edits_close_at = now() + interval '12 hours',
      accommodation_requests_close_at = now() + interval '12 hours' WHERE edition_slug = '2026';`);
    const enqueueReminders = "SET ROLE service_role; SELECT enqueue_deadline_emails('2026');";
    sql("SET ROLE service_role; UPDATE event_config SET team_deadline_emails_enabled = false WHERE edition_slug = '2026';");
    sql(enqueueReminders);
    assert.equal(sql("SELECT count(*) FROM workflow_email_queue;"), '0');
    sql("SET ROLE service_role; UPDATE event_config SET team_deadline_emails_enabled = true WHERE edition_slug = '2026';");
    sql(enqueueReminders);
    sql(enqueueReminders);
    assert.equal(sql("SELECT string_agg(event_type, ',' ORDER BY event_type) FROM workflow_email_queue;"),
      'team_edit_deadline');
    sql("UPDATE event_config SET team_edits_enabled = false WHERE edition_slug = '2026';");
    assert.equal(sql("SET ROLE service_role; SELECT event_type FROM claim_workflow_emails('2026');"),
      '');
    assert.equal(sql(submit('Hyderabad', 1)), 'Hyderabad|pending');
    assert.equal(sql(submit('Other city', 1)), 'Hyderabad|pending');
    const memberId = sql(`SELECT id FROM participants WHERE team_id = '${id}';`);
    const detailed = (ids, contact = memberId) =>
      `SET ROLE service_role; SELECT places, details->>'contactName', contact_phone
       FROM request_squad_accommodation_with_details(
         '${id}', '2026', 'Hyderabad', ARRAY[${ids.map((member) => `'${member}'`).join(',')}]::uuid[],
         '${contact}', '09_12', 'Step-free access');`;
    const outsiderId = crypto.randomUUID();
    rejects(detailed([outsiderId]), /Choose registered squad members/);
    rejects(detailed([memberId], outsiderId), /Choose registered squad members/);
    rejects(detailed([memberId, memberId]), /Choose registered squad members/);
    rejects(detailed([memberId]).replace('service_role', 'authenticated'), /permission denied/);
    assert.equal(sql(detailed([memberId])), '1||');
    sql(`DELETE FROM accommodation_requests WHERE team_id = '${id}';`);
    assert.equal(sql(detailed([memberId])), '1|Captain|9876543210');
    const submitter = crypto.randomUUID();
    sql(`INSERT INTO auth.users (id, email) VALUES ('${submitter}', 'submitter@example.test');`);
    const consent = {
      outstation: true, version: '2026-11-27', college: 'Test College', boys: 1, girls: 0,
      participantId: submitter, participantName: 'Captain', hasMinors: true, guardianPermission: true,
      acknowledgments: { rules: true, availability: true, bringables: true, belongings: true, contact: true },
    };
    const withConsent = (record) =>
      `SET ROLE service_role; SELECT consent->>'teamName', consent->>'participantName',
         (consent->>'acceptedAt') IS NOT NULL, details->>'boys'
       FROM request_squad_accommodation_with_consent(
         '${id}', '2026', 'Hyderabad', ARRAY['${memberId}']::uuid[], '${memberId}', NULL, NULL,
         '${JSON.stringify(record)}');`;
    rejects(withConsent({ ...consent, outstation: false }), /Complete all accommodation acknowledgments/);
    rejects(withConsent({ ...consent, guardianPermission: false }), /Complete all accommodation acknowledgments/);
    rejects(withConsent({ ...consent, acknowledgments: { ...consent.acknowledgments, rules: false } }), /Complete all accommodation acknowledgments/);
    rejects(withConsent({ ...consent, girls: 1 }), /Room counts must match/);
    rejects(withConsent(consent).replace('service_role', 'authenticated'), /permission denied/);
    assert.equal(sql(withConsent(consent)), '||f|');
    sql(`DELETE FROM accommodation_requests WHERE team_id = '${id}';`);
    sql(`UPDATE event_config SET accommodation_requests_close_at = now() WHERE edition_slug = '2026';`);
    rejects(withConsent(consent), /Accommodation requests are closed/);
    sql(`UPDATE event_config SET accommodation_requests_enabled = false,
      accommodation_requests_close_at = now() + interval '1 hour' WHERE edition_slug = '2026';`);
    rejects(withConsent(consent), /Accommodation requests are closed/);
    sql(`UPDATE event_config SET accommodation_requests_enabled = true WHERE edition_slug = '2026';`);
    sql('DELETE FROM workflow_email_queue;');
    assert.equal(sql(withConsent(consent)), 'Accommodation test|Captain|t|1');
    assert.equal(sql(withConsent({ ...consent, participantName: 'Retry' })), 'Accommodation test|Captain|t|1');
    rejects('SET ROLE authenticated; SELECT * FROM accommodation_requests;', /permission denied/);
    rejects(`SET ROLE authenticated; UPDATE accommodation_requests SET captain_remark = 'Unauthorized' WHERE team_id = '${id}';`, /permission denied/);
    rejects(`SET ROLE anon; SELECT captain_remark FROM accommodation_requests WHERE team_id = '${id}';`, /permission denied/);
    rejects(`SET ROLE service_role; UPDATE accommodation_requests SET captain_remark = ' ' WHERE team_id = '${id}';`, /violates check constraint/);
    assert.equal(sql(`SET ROLE service_role; UPDATE accommodation_requests
      SET captain_remark = 'Enter at the west gate.', captain_remark_revision = 1
      WHERE team_id = '${id}' AND edition_slug = '2026' AND captain_remark_revision = 0
      RETURNING status || ':' || captain_remark;`), 'pending:Enter at the west gate.');
    assert.equal(sql(`SELECT count(*) FROM workflow_email_queue WHERE event_type <> 'accommodation_pending';`), '0');
    rejects(submit('Hyderabad', 1).replace('service_role', 'authenticated'), /permission denied/);
    sql(`UPDATE event_config SET accommodation_requests_close_at = now() WHERE edition_slug = '2026';`);
    assert.equal(sql(`SET ROLE service_role; UPDATE accommodation_requests SET status = 'approved'
      WHERE team_id = '${id}' RETURNING status;`), 'approved');
    assert.equal(sql(`SELECT string_agg(event_type || ':' || recipient, ',' ORDER BY event_type, recipient)
      FROM workflow_email_queue;`),
    'accommodation_approved:stay@example.test,accommodation_approved:submitter@example.test,accommodation_pending:stay@example.test,accommodation_pending:submitter@example.test');
    sql(`SET ROLE service_role; UPDATE accommodation_requests SET status = 'approved' WHERE team_id = '${id}';`);
    assert.equal(sql("SET ROLE service_role; SELECT count(*) FROM claim_workflow_emails('2026');"), '4');
    assert.equal(sql("SET ROLE service_role; SELECT count(*) FROM claim_workflow_emails('2026');"), '0');
    sql(`UPDATE workflow_email_queue SET available_at = now();
      UPDATE workflow_email_queue SET sent_at = now() WHERE event_type = 'accommodation_approved';`);
    assert.equal(sql("SET ROLE service_role; SELECT count(*) FROM claim_workflow_emails('2026') WHERE attempts = 2;"), '2');
    sql(`SET ROLE service_role; UPDATE event_config SET accommodation_received_emails_enabled = false,
      accommodation_on_hold_emails_enabled = false WHERE edition_slug = '2026';
      UPDATE accommodation_requests SET status = 'on_hold' WHERE team_id = '${id}';
      UPDATE event_config SET accommodation_received_emails_enabled = true,
        accommodation_on_hold_emails_enabled = true WHERE edition_slug = '2026';`);
    assert.equal(sql("SELECT count(*) FROM workflow_email_queue WHERE suppressed_at IS NOT NULL;"), '4');
    sql("UPDATE workflow_email_queue SET available_at = now();");
    assert.equal(sql("SET ROLE service_role; SELECT count(*) FROM claim_workflow_emails('2026');"), '0');
    rejects("SET ROLE authenticated; SELECT * FROM claim_workflow_emails('2026');", /permission denied/);
    sql(`SET ROLE service_role;
      INSERT INTO registration_waitlist (edition_slug, name, email, phone)
      VALUES ('2026', 'Waitlisted captain', 'waitlist@example.test', '9876543210');
      UPDATE registration_waitlist SET status = 'notified' WHERE email = 'waitlist@example.test';`);
    assert.equal(sql(`SET ROLE service_role;
      SELECT event_type, recipient, team_id IS NULL
      FROM claim_workflow_emails('2026');`), 'waitlist_signup|waitlist@example.test|t');
    assert.equal(sql("SET ROLE service_role; SELECT count(*) FROM claim_workflow_emails('2026');"), '0');

    // Guest proposals are private and do not change an approved booking until accepted.
    const extraId = crypto.randomUUID();
    const proposed = {
      memberIds: [memberId, extraId], contactId: memberId, origin: 'Hyderabad', arrivalWindow: 'after_18',
      needs: null, proposedAt: '2026-12-12T12:00:00Z', consent: { ...consent, boys: 1, girls: 1 },
    };
    sql(`UPDATE teams SET captain_user_id = '${submitter}' WHERE id = '${id}';
      INSERT INTO participants(id, team_id, edition_slug, name, email, phone, college, degree, graduation_year, is_captain)
      VALUES ('${extraId}', '${id}', '2026', 'Extra Guest', 'guest@example.test', '9876543211', 'College', 'BTech', 2027, false);
      UPDATE accommodation_requests SET status = 'approved', silent_review_revision = request_revision + 1 WHERE team_id = '${id}';
      SET ROLE service_role;
      UPDATE accommodation_requests SET pending_guest_change = '${JSON.stringify(proposed)}' WHERE team_id = '${id}';`);
    const revision = Number(sql(`SELECT request_revision FROM accommodation_requests WHERE team_id = '${id}';`));
    const approval = (rev) => `SET ROLE service_role; SELECT apply_accommodation_guest_change('2026','${id}', ${rev}, 'test-reviewer');`;
    assert.equal(sql(`SELECT places, status FROM accommodation_requests WHERE team_id = '${id}';`), '1|approved');
    rejects(approval(revision).replace('service_role','authenticated'), /permission denied/);
    assert.equal(sql(approval(revision - 1)), 'f');
    const before = sql('SELECT count(*) FROM workflow_email_queue;');
    assert.equal(sql(approval(revision)), 't');
    assert.equal(sql(approval(revision)), 'f');
    assert.equal(sql(`SELECT places, status, details->>'girls', pending_guest_change IS NULL,
      guest_change_outcome->>'status', consent->>'participantId' FROM accommodation_requests WHERE team_id = '${id}';`),
      `2|approved|1|t|accepted|${submitter}`);
    sql(`SET ROLE service_role; UPDATE accommodation_requests SET status='rejected', decision_reason='No space' WHERE team_id='${id}';`);
    assert.equal(sql('SELECT count(*) FROM workflow_email_queue;'), before);
  } finally {
    pg('dropdb', [db]);
  }
});
