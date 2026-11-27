import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const migrations = new URL('../../supabase/migrations/', import.meta.url);
const quote = value => value == null ? 'NULL' : `'${String(value).replaceAll("'", "''")}'`;

test('Project report release, squad isolation, correction and notification queue', t => {
  const database = `vayuthon_report_test_${process.pid}`;
  const args = ['-h', '/tmp', '-d', database, '-v', 'ON_ERROR_STOP=1', '-qAt'];
  const run = sql => execFileSync('psql', args, {
    input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
  try {
    execFileSync('createdb', ['-h', '/tmp', database], { stdio: 'pipe' });
  } catch {
    t.skip('Local PostgreSQL unavailable');
    return;
  }
  try {
    run(`
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb DEFAULT '{}',
        raw_app_meta_data jsonb DEFAULT '{}', created_at timestamptz DEFAULT now());
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
      CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT 'service_role'::text $$;
    `);
    for (const name of readdirSync(migrations).filter(name => name.endsWith('.sql')).sort()) {
      run(readFileSync(new URL(name, migrations), 'utf8'));
    }
    const team = crypto.randomUUID();
    const judge = crypto.randomUUID();
    const captain = 'captain@test.example';
    const notes = { strengths: 'Clear demo', improvements: 'Measure reliability', nextSteps: 'Test under load' };
    const operation = (action, revision, feedback, email = captain, reason = null) => {
      const result = run(`SET ROLE service_role;
        SELECT project_report_operation('2026', ${quote(action)}, 'test_actor', ${quote(team)},
          ${revision ?? 'NULL'}, ${quote(feedback && JSON.stringify(feedback))}, ${quote(reason)}, ${quote(email)});`);
      return result ? JSON.parse(result) : null;
    };

    run(`
      INSERT INTO auth.users(id, email) VALUES ('${judge}', 'judge@test.example');
      UPDATE profiles SET role = 'judge' WHERE id = '${judge}';
      INSERT INTO teams(id, edition_slug, team_name, problem_statement_title, solution_medium,
        captain_name, captain_email, captain_phone, status)
      VALUES ('${team}', '2026', 'Squad Test', 'Reduce delays', 'software',
        'Captain', '${captain}', '9876543210', 'confirmed');
      INSERT INTO submissions(team_id, edition_slug, title, summary, github_url)
      VALUES ('${team}', '2026', 'Project Test', 'Reduce waiting time.', 'https://example.test/source');
      INSERT INTO team_staff_assignments(team_id, staff_id, assignment_type) VALUES ('${team}', '${judge}', 'jury');
      UPDATE event_config SET status = 'FLOOR_EVALUATION' WHERE edition_slug = '2026';
      UPDATE jury_rounds SET status = 'open' WHERE edition_slug = '2026' AND kind = 'floor';
      INSERT INTO evaluations(edition_slug, team_id, judge_id, round_id,
        score_innovation, score_feasibility, score_presentation, score_impact, status, feedback_strengths, feedback_improvements, feedback_next_steps)
      SELECT '2026', '${team}', '${judge}', id, 20, 22, 23, 25, 'submitted', 'Clear demo', 'Measure reliability', 'Test under load'
      FROM jury_rounds WHERE edition_slug = '2026' AND kind = 'floor';
    `);

    assert.throws(() => operation('generate'), /Close active judging/);
    run("UPDATE jury_rounds SET status = 'closed' WHERE edition_slug = '2026' AND kind = 'floor';");
    assert.equal(operation('generate').squads[0].status, 'draft');
    assert.equal(operation('generate').squads[0].revision, 0);
    assert.equal(operation('read'), null);
    assert.equal(operation('detail').project.rounds[0].total, 90);
    assert.equal(operation('detail').comments[0].strengths, 'Clear demo');
    assert.equal(operation('approve', 0, notes).status, 'approved');
    assert.throws(() => operation('publish', 1), /release judge feedback/);
    run("UPDATE event_config SET status = 'RESULTS_PUBLISHED', feedback_released = true WHERE edition_slug = '2026';");

    run(`UPDATE submissions SET title = 'Updated Project' WHERE team_id = '${team}';`);
    assert.throws(() => operation('publish', 1), /changed after approval/);
    assert.equal(operation('reopen', 1).status, 'draft');
    assert.equal(operation('approve', 2, notes).status, 'approved');
    const batch = [{ teamId: team, revision: 2 }, { teamId: team, revision: 3 }];
    const published = JSON.parse(run(`SET ROLE service_role; SELECT project_report_operation('2026',
      'publish_batch', 'test_actor', p_batch => ${quote(JSON.stringify(batch))});`));
    assert.equal(published.publishedCount, 1);
    assert.match(published.failures[0].error, /report changed/);
    assert.throws(() => operation('publish', 3), /report changed/);
    assert.equal(operation('read').project.title, 'Updated Project');
    assert.equal(operation('read', null, null, 'unrelated@test.example'), null);
    assert.equal(operation('list').squads[0].notificationStatus, 'queued');
    assert.equal(run("SET ROLE service_role; SELECT count(*) FROM claim_workflow_emails('2026') WHERE event_type = 'project_report_ready';"), '1');
    run("UPDATE workflow_email_queue SET sent_at = now() WHERE event_type = 'project_report_ready';");
    assert.equal(operation('list').squads[0].notificationStatus, 'sent');
    assert.throws(() => operation('correct', 4, notes), /supply a correction reason/);
    const correction = { ...notes, nextSteps: 'Measure peak load' };
    operation('correct', 4, correction, captain, 'Clarified test conditions');
    assert.equal(operation('read').notes.nextSteps, correction.nextSteps);
    assert.equal(operation('list').squads[0].notificationStatus, 'queued');
    assert.equal(run("SELECT reason FROM project_report_history WHERE action = 'correct';"), 'Clarified test conditions');
    assert.throws(() => run('SET ROLE authenticated; SELECT * FROM project_reports;'), /permission denied/);
    run("UPDATE event_config SET feedback_released = false WHERE edition_slug = '2026';");
    assert.equal(operation('read'), null);
    assert.equal(run("SET ROLE service_role; SELECT count(*) FROM claim_workflow_emails('2026') WHERE event_type = 'project_report_ready';"), '0');
    run("UPDATE workflow_email_queue SET suppressed_at = now() WHERE event_type = 'project_report_ready' AND sent_at IS NULL;");
    run("UPDATE event_config SET feedback_released = true WHERE edition_slug = '2026';");
    assert.equal(operation('list').squads[0].notificationStatus, 'failed');
    operation('notify', 5);
    assert.equal(operation('list').squads[0].notificationStatus, 'queued');
  } finally {
    execFileSync('dropdb', ['-h', '/tmp', '--if-exists', database], { stdio: 'pipe' });
  }
});
