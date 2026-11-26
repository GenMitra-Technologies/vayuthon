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
      CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}',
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
    sql(`INSERT INTO teams(id, edition_slug, team_name, problem_statement_title, captain_name, captain_email, captain_phone)
      VALUES ('${id}', '2026', 'Accommodation test', 'Test problem', 'Captain', 'stay@example.test', '9876543210');
      INSERT INTO participants(team_id, edition_slug, name, email, phone, college, degree, graduation_year, is_captain)
      VALUES ('${id}', '2026', 'Captain', 'stay@example.test', '9876543210', 'College', 'BTech', 2027, true);`);
    const submit = (origin, places) =>
      `SET ROLE service_role; SELECT origin, status FROM request_squad_accommodation('${id}', '2026', '${origin}', ${places});`;

    rejects(submit('Hyderabad', 1), /require a paid squad/);
    sql(`UPDATE teams SET status = 'confirmed', amount_paid = 0 WHERE id = '${id}';`);
    rejects(submit('Hyderabad', 1), /require a paid squad/);
    sql(`UPDATE teams SET amount_paid = 499 WHERE id = '${id}';`);
    rejects(submit('Hyderabad', 2), /cannot exceed the squad roster/);
    assert.equal(sql(submit('Hyderabad', 1)), 'Hyderabad|pending');
    assert.equal(sql(submit('Other city', 1)), 'Hyderabad|pending');
    rejects('SET ROLE authenticated; SELECT * FROM accommodation_requests;', /permission denied/);
    rejects(submit('Hyderabad', 1).replace('service_role', 'authenticated'), /permission denied/);
    assert.equal(sql(`SET ROLE service_role; UPDATE accommodation_requests SET status = 'approved'
      WHERE team_id = '${id}' RETURNING status;`), 'approved');
  } finally {
    pg('dropdb', [db]);
  }
});
