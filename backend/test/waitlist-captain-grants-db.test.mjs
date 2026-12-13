import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readdirSync, readFileSync } from 'node:fs';

test('a waitlist grant permits exactly one verified captain registration over capacity', async t => {
  const host = process.env.PGHOST || '/tmp';
  const database = `vayuthon_waitlist_${process.pid}`;
  try { execFileSync('createdb', ['-h', host, database], { stdio: 'pipe' }); }
  catch { return t.skip('Local PostgreSQL unavailable'); }
  const args = ['-h', host, '-d', database, '-v', 'ON_ERROR_STOP=1', '-qAt'];
  const sql = input => execFileSync('psql', args, { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  const admin = '10000000-0000-4000-8000-000000000001';
  const approved = '10000000-0000-4000-8000-000000000002';
  const unverified = '10000000-0000-4000-8000-000000000003';
  const expires = '10000000-0000-4000-8000-000000000004';
  const selection = '20000000-0000-4000-8000-000000000001';
  const unverifiedEntry = '20000000-0000-4000-8000-000000000002';
  const expiresEntry = '20000000-0000-4000-8000-000000000003';
  const grant = (id, actor = admin) => `SET ROLE service_role; SELECT grant_waitlist_captain('2026','${id}','${actor}');`;
  const register = (email, name, actor, fee = 499) => {
    const participants = JSON.stringify([{ name: 'Waitlist Builder', email, phone: '9876543210', is_captain: true, participant_status: 'independent' }]);
    return `SET ROLE service_role; SELECT ${actor ? `create_waitlist_granted_team('${actor}',` : 'create_deferred_public_team('}
      '2026','${name}','Useful project','software','Waitlist Builder','${email}','9876543210',TRUE,
       '${participants}',${fee},NULL,'cashfree','team_pass',499,0,NULL,NULL);`;
  };
  try {
    sql(`CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now());
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$;
      CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT 'service_role'::text$$;`);
    const migrations = new URL('../../supabase/migrations/', import.meta.url);
    for (const name of readdirSync(migrations).sort()) sql(readFileSync(new URL(name, migrations), 'utf8'));
    sql(`UPDATE event_config SET status='REGISTRATION_OPEN', registration_open_at=NULL, registration_close_at=now()+interval '1 hour',
      min_team_size=1, max_team_size=5, squad_registration_limit=1, public_checkout_enabled=true, enabled_payment_gateways='["cashfree"]',
      registration_plans='[{"id":"team_pass","name":"Team Pass","active":true,"price":499,"mealsIncluded":false}]' WHERE edition_slug='2026';
      INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
        ('${admin}','grant-admin@example.test',now()), ('${approved}','approved@example.test',now()),
        ('${unverified}','unverified@example.test',NULL), ('${expires}','expires@example.test',now());
      UPDATE profiles SET role='super_admin' WHERE id='${admin}';
      INSERT INTO teams(edition_slug,team_name,problem_statement_title,captain_name,captain_email,captain_phone,status,registration_plan)
        VALUES ('2026','Already Full','Fixture project','Fixture Captain','full@example.test','9876543210','confirmed','team_pass');
      INSERT INTO registration_waitlist(id,edition_slug,name,email,phone) VALUES
        ('${selection}','2026','Approved','approved@example.test','9876543210'),
        ('${unverifiedEntry}','2026','Unverified','unverified@example.test','9876543210'),
        ('${expiresEntry}','2026','Expires','expires@example.test','9876543210');`);
    for (const role of ['anon', 'authenticated']) {
      assert.equal(sql(`SELECT has_table_privilege('${role}','public.waitlist_captain_grants','SELECT');`), 'f');
      assert.equal(sql(`SELECT has_function_privilege('${role}','public.grant_waitlist_captain(text,uuid,uuid)','EXECUTE');`), 'f');
      assert.equal(sql(`SELECT has_function_privilege('${role}','public.create_waitlist_granted_team(uuid,text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric,text,text)','EXECUTE');`), 'f');
    }
    assert.throws(() => sql(grant(selection, approved)), /Only Super Admin/);
    assert.throws(() => sql(grant(unverifiedEntry)), /verify the same email/);
    sql(grant(selection));
    sql(grant(selection));
    sql(grant(expiresEntry));
    assert.equal(sql('SELECT count(*) FROM waitlist_captain_grants;'), '2');
    assert.throws(() => sql(register('approved@example.test','Public Must Block')), /confirmed-squad limit/);
    assert.throws(() => sql(register('other@example.test','Wrong Identity',approved)), /unused waitlist/);
    assert.throws(() => sql(register('approved@example.test','Wrong Price',approved,498)), /fee does not match/i);
    assert.equal(sql(`SELECT consumed_team_id IS NULL FROM waitlist_captain_grants WHERE captain_id='${approved}';`), 't');

    const concurrent = promisify(execFile);
    const attempts = await Promise.allSettled(['Grant Winner One','Grant Winner Two'].map(name =>
      concurrent('psql', [...args, '-c', register('approved@example.test',name,approved)])));
    assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1);
    const saved = JSON.parse(attempts.find(result => result.status === 'fulfilled').value.stdout);
    assert.equal(saved.status, 'pending_payment');
    assert.equal(sql(`SELECT t.captain_user_id=g.captain_id,t.original_price::int,
      (SELECT count(*) FROM payments p WHERE p.team_id=t.id), (SELECT squad_registration_limit FROM event_config WHERE edition_slug='2026')
      FROM teams t JOIN waitlist_captain_grants g ON g.consumed_team_id=t.id WHERE t.id='${saved.team_id}';`), 't|499|0|1');
    sql(`SET ROLE service_role; SELECT attach_first_registration_payment('${saved.team_id}',
      'team_pass','cashfree','fixture-grant-order',499,49900,'INR','receipt');
      SELECT confirm_gateway_payment('fixture-grant-order','fixture-grant-payment',NULL,49900,'INR');`);
    assert.equal(sql(`SELECT count(*) FROM teams WHERE status='confirmed';`), '2');
    assert.throws(() => sql(register('public@example.test','Still Blocked')), /confirmed-squad limit/);

    sql(`UPDATE event_config SET registration_close_at=now()-interval '1 minute' WHERE edition_slug='2026';`);
    assert.throws(() => sql(register('expires@example.test','After Deadline',expires)), /deadline/);
    assert.equal(sql(`SELECT consumed_team_id IS NULL FROM waitlist_captain_grants WHERE captain_id='${expires}';`), 't');
  } finally {
    execFileSync('dropdb', ['-h', host, database], { stdio: 'pipe' });
  }
});
