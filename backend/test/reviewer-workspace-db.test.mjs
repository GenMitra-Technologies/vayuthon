import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('reviewer migrations support service-only, edition and revision-bound research', t => {
  const db = `reviewer_workspace_${process.pid}`;
  const run = sql => execFileSync('psql', ['-h','/tmp','-d',db,'-v','ON_ERROR_STOP=1','-Atq'], { input: sql, encoding: 'utf8', stdio: ['pipe','pipe','pipe'] }).trim();
  try { execFileSync('createdb', ['-h','/tmp',db], { stdio: 'pipe' }); }
  catch { t.skip('Local PostgreSQL unavailable'); return; }
  const migration = name => run(readFileSync(new URL('../../supabase/migrations/' + name, import.meta.url), 'utf8'));
  try {
    run(`CREATE TYPE app_role AS ENUM ('super_admin','admin','judge','mentor','captain','participant','volunteer','onboarder','helpdesk','coordinator','ambassador');
      CREATE TABLE profiles (id uuid PRIMARY KEY, role app_role NOT NULL);
      CREATE TABLE teams (id uuid PRIMARY KEY, status text, edition_slug text, problem_statement_title text);
      GRANT SELECT, UPDATE ON profiles, teams TO service_role;
      GRANT USAGE ON SCHEMA public TO service_role;`);
    migration('20261124000002_staff_role_grants.sql');
    migration('20261201140000_generalize_account_role_grants.sql');
    migration('20261201150000_disallow_super_admin_role_grants.sql');
    migration('20261209182227_add_reviewer_role.sql');
    migration('20261209182234_reviewer_workspace.sql');
    const [team, primary, secondary, judge] = Array.from({ length: 4 }, () => crypto.randomUUID());
    run(`INSERT INTO profiles VALUES ('${primary}','reviewer'),('${secondary}','participant'),('${judge}','judge');
      INSERT INTO teams VALUES ('${team}','confirmed','fixture','Problem');
      SELECT set_staff_role_grant('${secondary}','reviewer',true,'test');`);
    const save = (actor, rev = 0, statement = 'Problem', edition = 'fixture') =>
      run(`SET ROLE service_role; SELECT save_reviewer_research('${actor}','${team}','${edition}','${statement}','Research',${rev})->>'revision';`);
    assert.equal(save(primary), '1');
    assert.equal(save(secondary), '1');
    assert.throws(() => save(judge));
    assert.throws(() => save(primary));
    assert.throws(() => save(primary, 1, 'Problem', 'another-edition'));
    run(`UPDATE teams SET problem_statement_title='New statement';`);
    assert.throws(() => save(primary, 1));
    assert.equal(save(primary, 1, 'New statement'), '2');
    run(`SELECT set_staff_role_grant('${secondary}','reviewer',false,'test');`);
    assert.throws(() => save(secondary, 1, 'New statement'));
    for (const role of ['anon','authenticated']) {
      assert.equal(run(`SELECT has_table_privilege('${role}', 'reviewer_research_summaries', 'SELECT')`), 'f');
      assert.equal(run(`SELECT has_function_privilege('${role}', 'save_reviewer_research(uuid,uuid,text,text,text,integer)', 'EXECUTE')`), 'f');
    }
    assert.equal(run(`SELECT relrowsecurity FROM pg_class WHERE oid = 'public.reviewer_research_summaries'::regclass;`), 't');
    run(`UPDATE teams SET status='cancelled';`);
    assert.throws(() => save(primary, 2, 'New statement'));
  } finally { execFileSync('dropdb', ['-h','/tmp','--if-exists',db], { stdio: 'pipe' }); }
});
