import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const TEST_DB = 'vayuthon_v2_disposable_test';
const USER = os.userInfo().username;
const PSQL_BASE = `psql -h /tmp -U ${USER} -d ${TEST_DB} -v ON_ERROR_STOP=1`;

function runPsql(sql, expectFail = false) {
  try {
    const cmd = `psql -h /tmp -U ${USER} -d ${TEST_DB} -v ON_ERROR_STOP=1`;
    const output = execSync(cmd, { input: sql, stdio: ['pipe', 'pipe', 'pipe'] }).toString();
    if (expectFail) {
      assert.fail(`Expected query to fail, but succeeded: ${sql}`);
    }
    return output;
  } catch (err) {
    if (expectFail) {
      return err.stderr ? err.stderr.toString() : err.message;
    }
    throw new Error(`PSQL execution failed: ${err.stderr ? err.stderr.toString() : err.message}`);
  }
}

test('Disposable Local Database Security & Constraint Verification', async (t) => {
  // 1. Setup disposable database
  try {
    execSync(`dropdb -h /tmp -U ${USER} --if-exists ${TEST_DB}`, { stdio: 'pipe' });
    execSync(`createdb -h /tmp -U ${USER} ${TEST_DB}`, { stdio: 'pipe' });
  } catch (err) {
    console.warn('Skipping local PostgreSQL test: unable to connect to local socket.', err.message);
    t.skip('Local PostgreSQL not available');
    return;
  }

  try {
    // 2. Setup mock Supabase environment (roles & auth schema)
    runPsql(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
          CREATE ROLE anon NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
          CREATE ROLE authenticated NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
          CREATE ROLE service_role NOLOGIN;
        END IF;
      END $$;

      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE OR REPLACE FUNCTION auth.role() RETURNS text AS $$ SELECT 'service_role'::text; $$ LANGUAGE sql STABLE;
      CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb AS $$ SELECT '{}'::jsonb; $$ LANGUAGE sql STABLE;
    `);

    // 3. Apply Migrations 001 and 002 from canonical supabase/migrations directory
    const currentDir = path.dirname(new URL(import.meta.url).pathname);
    const migration001Path = path.resolve(currentDir, '../../supabase/migrations/20261016000001_initial_schema.sql');
    const migration002Path = path.resolve(currentDir, '../../supabase/migrations/20261016000002_seed_data.sql');

    execSync(`${PSQL_BASE} -f ${migration001Path}`, { stdio: 'pipe' });
    execSync(`${PSQL_BASE} -f ${migration002Path}`, { stdio: 'pipe' });

    // 3.1 Verify Seeded Configuration Matches Confirmed Decisions
    const configOut = runPsql(`
      SELECT registration_fee, fee_unit, currency, status, current_phase,
             event_date::text, duration_hours, time_status,
             start_at::text, end_at::text, registration_open_at, registration_close_at, submission_deadline,
             timezone
      FROM public.event_config WHERE edition_slug = '2026';
    `);
    assert.match(configOut, /^\s*999\.00\s*\|/m, 'The historical seed predates the ₹499 pricing migration');
    assert.ok(configOut.includes('per_team'), 'Expected fee_unit per_team');
    assert.ok(configOut.includes('INR'), 'Expected currency INR');
    assert.ok(configOut.includes('REGISTRATION_CLOSED'), 'Expected initial status REGISTRATION_CLOSED');
    assert.ok(configOut.includes('2026-12-19'), 'Expected event_date 2026-12-19');
    assert.ok(configOut.includes('24'), 'Expected duration_hours 24');
    assert.ok(configOut.includes('tba'), 'Expected time_status tba');
    assert.ok(configOut.includes('Asia/Kolkata'), 'Expected timezone Asia/Kolkata');

    // 3.2 Verify PostgreSQL Column Data Types (DATE vs TIMESTAMPTZ)
    const colTypes = runPsql(`
      SELECT concat(column_name, ':', data_type)
      FROM information_schema.columns
      WHERE table_name = 'event_config'
        AND column_name IN ('event_date', 'start_at', 'end_at', 'registration_open_at', 'registration_close_at', 'submission_deadline', 'timezone');
    `);
    assert.ok(colTypes.includes('event_date:date'), 'Expected event_date to be type DATE');
    assert.ok(colTypes.includes('start_at:timestamp with time zone'), 'Expected start_at to be TIMESTAMPTZ');
    assert.ok(colTypes.includes('end_at:timestamp with time zone'), 'Expected end_at to be TIMESTAMPTZ');
    assert.ok(colTypes.includes('registration_open_at:timestamp with time zone'), 'Expected registration_open_at to be TIMESTAMPTZ');
    assert.ok(colTypes.includes('registration_close_at:timestamp with time zone'), 'Expected registration_close_at to be TIMESTAMPTZ');
    assert.ok(colTypes.includes('submission_deadline:timestamp with time zone'), 'Expected submission_deadline to be TIMESTAMPTZ');
    assert.ok(colTypes.includes('timezone:text'), 'Expected timezone column to be text');

    // 3.3 Verify explicit timezone-aware TIMESTAMPTZ storage in UTC and retrieval in IST
    runPsql(`
      SET TIME ZONE 'UTC';
      UPDATE public.event_config
      SET start_at = '2026-12-19 09:00:00+05:30',
          end_at = '2026-12-20 09:00:00+05:30',
          time_status = 'confirmed'
      WHERE edition_slug = '2026';
    `);

    // In UTC session: start_at should be stored as UTC instant (03:30:00+00)
    const utcInstants = runPsql(`
      SET TIME ZONE 'UTC';
      SELECT start_at::text, end_at::text FROM public.event_config WHERE edition_slug = '2026';
    `);
    assert.ok(utcInstants.includes('2026-12-19 03:30:00+00'), 'Expected UTC instant 2026-12-19 03:30:00+00');
    assert.ok(utcInstants.includes('2026-12-20 03:30:00+00'), 'Expected UTC instant 2026-12-20 03:30:00+00');

    // In Asia/Kolkata session: start_at should format as IST (09:00:00+05:30)
    const istInstants = runPsql(`
      SET TIME ZONE 'Asia/Kolkata';
      SELECT start_at::text, end_at::text FROM public.event_config WHERE edition_slug = '2026';
    `);
    assert.ok(istInstants.includes('2026-12-19 09:00:00+05:30'), 'Expected IST instant 2026-12-19 09:00:00+05:30');
    assert.ok(istInstants.includes('2026-12-20 09:00:00+05:30'), 'Expected IST instant 2026-12-20 09:00:00+05:30');

    // 3.4 Verify database check constraint chk_event_time_invariants enforces all time invariants
    // A. TBA requires NULL start/end timestamps
    const tbaErr = runPsql(`
      UPDATE public.event_config
      SET time_status = 'tba', start_at = '2026-12-19 09:00:00+05:30', end_at = NULL
      WHERE edition_slug = '2026';
    `, true);
    assert.ok(tbaErr.includes('chk_event_time_invariants'), 'Expected chk_event_time_invariants violation for TBA with start_at');

    // B. Confirmed requires both timestamps
    const missingEndDbErr = runPsql(`
      UPDATE public.event_config
      SET time_status = 'confirmed', start_at = '2026-12-19 09:00:00+05:30', end_at = NULL
      WHERE edition_slug = '2026';
    `, true);
    assert.ok(missingEndDbErr.includes('chk_event_time_invariants'), 'Expected chk_event_time_invariants violation for confirmed with missing end_at');

    // C. End timestamp must follow start timestamp
    const reversedDbErr = runPsql(`
      UPDATE public.event_config
      SET time_status = 'confirmed', start_at = '2026-12-20 09:00:00+05:30', end_at = '2026-12-19 09:00:00+05:30'
      WHERE edition_slug = '2026';
    `, true);
    assert.ok(reversedDbErr.includes('chk_event_time_invariants'), 'Expected chk_event_time_invariants violation for end_at <= start_at');

    // D. Interval must match duration_hours (12h vs 24h)
    const durationDbErr = runPsql(`
      UPDATE public.event_config
      SET time_status = 'confirmed', start_at = '2026-12-19 09:00:00+05:30', end_at = '2026-12-19 21:00:00+05:30'
      WHERE edition_slug = '2026';
    `, true);
    assert.ok(durationDbErr.includes('chk_event_time_invariants'), 'Expected chk_event_time_invariants violation for interval mismatch');

    // Revert back to seeded clean TBA state
    runPsql(`
      UPDATE public.event_config
      SET start_at = NULL, end_at = NULL, time_status = 'tba'
      WHERE edition_slug = '2026';
    `);

    // 4. Test: Unauthenticated anon role is strictly FORBIDDEN from executing create_team_with_participants
    const anonErr = runPsql(`
      SET ROLE anon;
      SELECT public.create_team_with_participants(
        '2026', 'Hacker Squad', 'Stealth Exploit', 'software',
        'Anon Attacker', 'attacker@dark.net', '1234567890', true,
        '[{"name":"Attacker","email":"attacker@dark.net","phone":"1234567890","college":"Dark","degree":"BS","graduation_year":2026,"is_captain":true}]'::jsonb,
        0.00, NULL, 'free_exemption'
      );
    `, true);
    assert.ok(anonErr.includes('permission denied for function create_team_with_participants'), 'Expected permission denied for anon execution');

    // 5. Test: Calling function when registration is closed throws exception
    const closedErr = runPsql(`
      SET ROLE service_role;
      SELECT public.create_team_with_participants(
        '2026', 'Squad One', 'Robotics rover', 'hardware',
        'Capt One', 'capt1@chalapathi.edu', '9876543210', true,
        '[{"name":"Capt One","email":"capt1@chalapathi.edu","phone":"9876543210","college":"Chalapathi","degree":"BTech","graduation_year":2026,"is_captain":true}]'::jsonb,
        0.00, NULL, 'free_exemption'
      );
    `, true);
    assert.ok(closedErr.includes('Registration is currently closed for edition 2026'), 'Expected closed registration rejection');

    // 6. Test: Enable registration with valid open dates and create team atomically
    runPsql(`
      RESET ROLE;
      UPDATE public.event_config 
      SET status = 'REGISTRATION_OPEN',
          registration_open_at = NOW() - INTERVAL '1 day',
          registration_close_at = NOW() + INTERVAL '30 days'
      WHERE edition_slug = '2026';
    `);

    const successOut = runPsql(`
      SET ROLE service_role;
      SELECT public.create_team_with_participants(
        '2026', 'CyberDrones Alpha', 'Autonomous drone inspection with edge AI', 'hybrid',
        'Vikram Rao', 'vikram.real@chalapathi.edu', '9876543210', true,
        '[
          {"name":"Vikram Rao","email":"vikram.real@chalapathi.edu","phone":"9876543210","college":"Chalapathi","degree":"B.Tech","graduation_year":2026,"is_captain":true},
          {"name":"Ananya Sen","email":"ananya.real@chalapathi.edu","phone":"9876543211","college":"Chalapathi","degree":"B.Tech","graduation_year":2026,"is_captain":false}
        ]'::jsonb,
        0.00, NULL, 'free_exemption'
      );
    `);
    assert.ok(successOut.includes('confirmed'), 'Expected team creation to return confirmed status');

    // Verify database counts
    const teamCountOut = runPsql(`SELECT count(*) FROM public.teams WHERE team_name = 'CyberDrones Alpha';`);
    assert.ok(teamCountOut.includes('1'), 'Expected 1 team row inserted');

    const participantCountOut = runPsql(`SELECT count(*) FROM public.participants WHERE edition_slug = '2026';`);
    assert.ok(participantCountOut.includes('2'), 'Expected 2 participant rows inserted');

    // 6.1 Test: Create team with confirmed fee (999.00) returns pending_payment and creates payment row
    const paidTeamOut = runPsql(`
      SET ROLE service_role;
      SELECT public.create_team_with_participants(
        '2026', 'Paid Squad Beta', 'Smart agricultural monitoring', 'hardware',
        'Priya Nair', 'priya.nair@chalapathi.edu', '9876543220', true,
        '[
          {"name":"Priya Nair","email":"priya.nair@chalapathi.edu","phone":"9876543220","college":"Chalapathi","degree":"B.Tech","graduation_year":2026,"is_captain":true},
          {"name":"Rahul Sharma","email":"rahul.sharma@chalapathi.edu","phone":"9876543221","college":"Chalapathi","degree":"B.Tech","graduation_year":2026,"is_captain":false}
        ]'::jsonb,
        999.00, 'order_test_99900', 'razorpay'
      );
    `);
    assert.ok(paidTeamOut.includes('pending_payment'), 'Expected paid team creation to return pending_payment status');

    const paymentRowOut = runPsql(`SELECT amount, amount_subunits, currency, status, provider FROM public.payments WHERE order_id = 'order_test_99900';`);
    assert.ok(paymentRowOut.includes('999.00'), 'Expected payment record with amount 999.00');
    assert.ok(paymentRowOut.includes('99900'), 'Expected payment record with 99900 paise');
    assert.ok(paymentRowOut.includes('INR'), 'Expected payment record with currency INR');
    assert.ok(paymentRowOut.includes('created'), 'Expected payment record status created');
    assert.ok(paymentRowOut.includes('razorpay'), 'Expected payment record provider razorpay');

    // 7. Test: Duplicate participant email triggers unique violation and rolls back team insert
    const dupEmailErr = runPsql(`
      SET ROLE service_role;
      SELECT public.create_team_with_participants(
        '2026', 'Totally Different Squad Name', 'Different problem statement', 'software',
        'Duplicate Person', 'ananya.real@chalapathi.edu', '9876543212', true,
        '[
          {"name":"Duplicate Person","email":"ananya.real@chalapathi.edu","phone":"9876543212","college":"Other","degree":"B.Tech","graduation_year":2026,"is_captain":true}
        ]'::jsonb,
        0.00, NULL, 'free_exemption'
      );
    `, true);
    assert.ok(dupEmailErr.includes('duplicate key value violates unique constraint') || dupEmailErr.includes('idx_participants_email') || dupEmailErr.includes('participants_edition_slug_email_key'), 'Expected unique constraint violation on email');

    // Verify rollback: 'Totally Different Squad Name' was NOT inserted
    const rollbackCheck = runPsql(`SELECT count(*) FROM public.teams WHERE team_name = 'Totally Different Squad Name';`);
    assert.ok(rollbackCheck.includes('0'), 'Expected failed team insert to have completely rolled back');

    // 8. Test: Duplicate team name triggers unique constraint
    const dupTeamErr = runPsql(`
      SET ROLE service_role;
      SELECT public.create_team_with_participants(
        '2026', 'CyberDrones Alpha', 'Brand new problem', 'software',
        'New Captain', 'newcapt@chalapathi.edu', '9876543213', true,
        '[
          {"name":"New Captain","email":"newcapt@chalapathi.edu","phone":"9876543213","college":"Chalapathi","degree":"B.Tech","graduation_year":2026,"is_captain":true}
        ]'::jsonb,
        0.00, NULL, 'free_exemption'
      );
    `, true);
    assert.ok(dupTeamErr.includes('duplicate key value violates unique constraint') || dupTeamErr.includes('teams_edition_slug_team_name_key'), 'Expected unique constraint violation on team name');

    // 9. Test: Anon role cannot create tables in schema public (REVOKE CREATE ON SCHEMA public)
    const createTableErr = runPsql(`
      SET ROLE anon;
      CREATE TABLE public.exploit_table (id int);
    `, true);
    assert.ok(createTableErr.includes('permission denied for schema public'), 'Expected schema CREATE permission denied for anon');

    // 10. Test: Anon role cannot insert directly into public.teams or public.payments (Unauthorized Write)
    const directInsertErr = runPsql(`
      SET ROLE anon;
      INSERT INTO public.teams (edition_slug, team_name, problem_statement_title, solution_medium, captain_name, captain_email, captain_phone, captain_consent)
      VALUES ('2026', 'Exploit Squad', 'Tamper', 'software', 'Attacker', 'attacker@dark.net', '1234567890', true);
    `, true);
    assert.ok(directInsertErr.includes('permission denied for table teams'), 'Expected table INSERT permission denied for anon');

    // 11. Test: Trigger prevents transitioning payment status from 'refunded' to 'success'
    runPsql(`
      SET ROLE service_role;
      INSERT INTO public.payments (
        team_id, edition_slug, provider, order_id, amount, amount_subunits, currency, status, receipt
      ) VALUES (
        (SELECT id FROM public.teams WHERE team_name = 'CyberDrones Alpha' LIMIT 1),
        '2026', 'razorpay', 'order_test_trigger_terminal', 500.00, 50000, 'INR', 'refunded', 'RCPT-TRIGGER-TEST'
      );
    `);

    const triggerRevertErr = runPsql(`
      SET ROLE service_role;
      UPDATE public.payments
      SET status = 'success'
      WHERE order_id = 'order_test_trigger_terminal';
    `, true);
    assert.ok(triggerRevertErr.includes('Cannot transition payment') && triggerRevertErr.includes('terminal status refunded'), 'Expected trigger to block reversion from refunded to success');

    const pricingMigration = path.resolve(currentDir, '../../supabase/migrations/20261112183500_update_registration_fee_499.sql');
    execSync(`${PSQL_BASE} -f ${pricingMigration}`, { stdio: 'pipe' });
    const updatedFee = runPsql("SELECT registration_fee FROM public.event_config WHERE edition_slug = '2026';");
    assert.match(updatedFee, /^\s*499\.00\s*$/m, 'The pricing migration updates the historical seed to ₹499');

  } finally {
    // 9. Teardown: Cleanly drop disposable test database
    try {
      execSync(`dropdb -h /tmp -U ${USER} --if-exists ${TEST_DB}`, { stdio: 'pipe' });
    } catch {
      // Ignore teardown errors
    }
  }
});
