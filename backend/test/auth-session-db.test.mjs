import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('active session checks reject removed, expired and banned sessions and are service-only', t => {
  const database = `vayuthon_auth_sessions_${process.pid}`;
  const run = input => execFileSync('psql', ['-X', '-h', '/tmp', '-d', database, '-v', 'ON_ERROR_STOP=1', '-qAt'], {
    input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();

  try {
    execFileSync('createdb', ['-h', '/tmp', database], { stdio: 'pipe' });
  } catch {
    t.skip('Local PostgreSQL is unavailable.');
    return;
  }

  try {
    if (run("SELECT count(*) FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role');") !== '3') {
      t.skip('Local Supabase test roles are unavailable.');
      return;
    }
    run(`
      CREATE SCHEMA auth;
      CREATE TABLE auth.users (id uuid PRIMARY KEY, banned_until timestamptz);
      CREATE TABLE auth.sessions (id uuid PRIMARY KEY, user_id uuid REFERENCES auth.users(id), not_after timestamptz);
    `);
    run(readFileSync(new URL('../../supabase/migrations/20261128120000_check_active_auth_sessions.sql', import.meta.url), 'utf8'));

    const owner = '00000000-0000-4000-8000-000000000001';
    const other = '00000000-0000-4000-8000-000000000002';
    const session = '00000000-0000-4000-8000-000000000003';
    const check = user => `SET ROLE service_role; SELECT public.is_auth_session_active('${session}', '${user}');`;
    run(`INSERT INTO auth.users(id) VALUES ('${owner}'), ('${other}'); INSERT INTO auth.sessions VALUES ('${session}', '${owner}', NULL);`);

    assert.equal(run(check(owner)), 't');
    assert.equal(run(check(other)), 'f');
    for (const role of ['anon', 'authenticated']) {
      assert.equal(run(`SELECT has_function_privilege('${role}', 'public.is_auth_session_active(uuid,uuid)', 'EXECUTE');`), 'f');
    }

    run("UPDATE auth.users SET banned_until = now() + interval '1 hour';");
    assert.equal(run(check(owner)), 'f');
    run("UPDATE auth.users SET banned_until = now() - interval '1 hour';");
    assert.equal(run(check(owner)), 't');
    run("UPDATE auth.sessions SET not_after = now() - interval '1 second';");
    assert.equal(run(check(owner)), 'f');
    run('DELETE FROM auth.sessions;');
    assert.equal(run(check(owner)), 'f');
  } finally {
    execFileSync('dropdb', ['-h', '/tmp', database], { stdio: 'pipe' });
  }
});
