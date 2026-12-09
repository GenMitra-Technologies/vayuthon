import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('CRM migration preserves legacy leads, restricts access, and validates callback ownership', t => {
  const database = `vayuthon_crm_tracking_${process.pid}`;
  const run = sql => execFileSync('psql', ['-h', '/tmp', '-d', database, '-v', 'ON_ERROR_STOP=1', '-Atq'], {
    input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
  const migration = filename => readFileSync(new URL(`../../supabase/migrations/${filename}`, import.meta.url), 'utf8');
  try { execFileSync('createdb', ['-h', '/tmp', database], { stdio: 'pipe' }); }
  catch { t.skip('Local PostgreSQL unavailable'); return; }
  try {
    const [agent, team, account] = Array.from({ length: 3 }, () => crypto.randomUUID());
    run(`CREATE SCHEMA auth;
      CREATE TABLE auth.users (id uuid PRIMARY KEY);
      CREATE TABLE public.profiles (id uuid PRIMARY KEY);
      CREATE TABLE public.teams (id uuid PRIMARY KEY);
      INSERT INTO public.profiles VALUES ('${agent}'), ('${account}');
      INSERT INTO public.teams VALUES ('${team}');`);
    run(migration('20261202120000_helpdesk_leads.sql'));
    run(`INSERT INTO public.helpdesk_leads (team_id, stage, next_follow_up_at, notes)
        VALUES ('${team}', 'follow_up', '2026-12-10', '[{"note":"legacy"}]');
      INSERT INTO public.helpdesk_user_leads (user_id, stage) VALUES ('${account}', 'interested');`);
    run(migration('20261209123538_crm_follow_up_tracking.sql'));
    assert.equal(run("SELECT stage, next_follow_up_at, notes->0->>'note', owner_id IS NULL, follow_up_time IS NULL FROM public.helpdesk_leads"), 'follow_up|2026-12-10|legacy|t|t');
    assert.equal(run("SELECT stage, owner_id IS NULL FROM public.helpdesk_user_leads"), 'interested|t');
    for (const [table, id] of [['helpdesk_leads', team], ['helpdesk_user_leads', team]]) {
      assert.equal(run(`SELECT relrowsecurity FROM pg_class WHERE oid = 'public.${table}'::regclass`), 't');
      for (const role of ['anon', 'authenticated']) {
        assert.equal(run(`SELECT has_table_privilege('${role}', 'public.${table}', 'SELECT'), has_table_privilege('${role}', 'public.${table}', 'UPDATE')`), 'f|f');
      }
      assert.equal(run(`SET ROLE service_role; UPDATE public.${table}
        SET stage='needs_help', owner_id='${agent}', next_follow_up_at='2026-12-10', follow_up_time='14:30'
        RETURNING owner_id, follow_up_time;`), `${agent}|14:30:00`);
      assert.throws(() => run(`UPDATE public.${table} SET next_follow_up_at=NULL`));
      assert.throws(() => run(`UPDATE public.${table} SET stage='other'`));
      assert.throws(() => run(`UPDATE public.${table} SET owner_id='${id}'`), undefined, 'a non-profile squad ID is not an owner');
    }
    run(`DELETE FROM public.profiles WHERE id='${agent}'`);
    assert.equal(run('SELECT owner_id IS NULL FROM public.helpdesk_leads'), 't');
    assert.equal(run('SELECT owner_id IS NULL FROM public.helpdesk_user_leads'), 't');
  } finally { execFileSync('dropdb', ['-h', '/tmp', '--if-exists', database], { stdio: 'pipe' }); }
});
