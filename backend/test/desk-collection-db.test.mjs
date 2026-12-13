import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

test('desk collection closes only the matching order set and records exactly one verified receipt', t => {
  const host = process.env.PGHOST || '/tmp';
  const database = `vayuthon_desk_${process.pid}`;
  try { execFileSync('createdb', ['-h', host, database], { stdio: 'pipe' }); }
  catch { return t.skip('Local PostgreSQL unavailable'); }
  const sql = input => execFileSync('psql', ['-h', host, '-d', database, '-v', 'ON_ERROR_STOP=1', '-qAt'],
    { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  const fails = (statement, message) => assert.throws(() => sql(statement), error => message.test(String(error.stderr)));
  try {
    sql(`CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now()); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$; CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$; CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT 'service_role'::text$$;`);
    const migrations = new URL('../../supabase/migrations/', import.meta.url);
    for (const name of readdirSync(migrations).sort()) sql(readFileSync(new URL(name, migrations), 'utf8'));

    const actor = crypto.randomUUID(), team = crypto.randomUUID(), other = crypto.randomUUID();
    sql(`UPDATE event_config SET registration_close_at = now() + interval '1 hour', squad_registration_limit=NULL,
      registration_plans = '[{"id":"team_pass","name":"Team Pass","price":499,"mealsIncluded":false}]' WHERE edition_slug='2026';
      INSERT INTO auth.users(id,email) VALUES ('${actor}','desk-staff@example.test');
      INSERT INTO teams(id,edition_slug,team_name,problem_statement_title,solution_medium,captain_name,captain_email,captain_phone,status,registration_plan,original_price)
      VALUES ('${team}','2026','Desk fixture','Desk fixture challenge','software','Captain','desk-squad@example.test','9876543210','pending_payment','team_pass',499),
      ('${other}','2026','Desk fixture two','Desk fixture challenge','software','Captain','desk-other@example.test','9876543211','pending_payment','team_pass',499);
      INSERT INTO payments(team_id,edition_slug,provider,order_id,amount,amount_subunits,currency,status,receipt)
      VALUES ('${team}','2026','cashfree','fixture-desk-online',499,49900,'INR','created','online');
      INSERT INTO helpdesk_payment_links(token_hash,team_id,order_id,created_by,expires_at)
      VALUES (repeat('b',64),'${team}','fixture-desk-online','${actor}',now()+interval '1 hour');`);
    const prepare = (id, order = '', amount = 49900) => `SET ROLE service_role;
      SELECT public.prepare_existing_squad_collection('${id}','2026','${actor}','team_pass',${amount},'INR',ARRAY[${order ? "'" + order + "'" : ''}]::text[]);`;
    const confirm = (id, ref = 'ABC123456789') => `SET ROLE service_role; SELECT public.confirm_prepared_squad_collection('cash_desk_${id}','${actor}','upi','${ref}');`;
    for (const role of ['anon','authenticated']) {
      assert.equal(sql(`SELECT has_function_privilege('${role}','public.prepare_existing_squad_collection(uuid,text,uuid,text,integer,text,text[])','EXECUTE');`), 'f');
      assert.equal(sql(`SELECT has_function_privilege('${role}','public.confirm_prepared_squad_collection(text,uuid,text,text)','EXECUTE');`), 'f');
    }
    fails(prepare(team), /checkout changed/);
    fails(prepare(team, 'fixture-desk-online', 1), /balance changed/);
    assert.equal(sql("SELECT status FROM payments WHERE order_id='fixture-desk-online';"), 'created');
    assert.equal(JSON.parse(sql(prepare(team, 'fixture-desk-online'))).success, true);
    assert.equal(JSON.parse(sql(prepare(team))).alreadyPrepared, true);
    assert.equal(sql(`SELECT status FROM teams WHERE id='${team}'`), 'pending_payment');
    assert.equal(sql("SELECT revoked_at IS NOT NULL FROM helpdesk_payment_links WHERE order_id='fixture-desk-online'"), 't');
    assert.equal(sql("SELECT status,plan_change_retired_at IS NOT NULL FROM payments WHERE order_id='fixture-desk-online'"), 'failed|t');
    fails(`INSERT INTO payments(team_id,edition_slug,provider,order_id,amount,amount_subunits,currency,status,receipt)
      VALUES ('${team}','2026','cashfree','fixture-desk-retry',499,49900,'INR','created','retry');`, /switched to desk collection/);
    assert.equal(JSON.parse(sql(confirm(team))).duplicate, false);
    assert.equal(JSON.parse(sql(confirm(team, 'abc123456789'))).duplicate, true);
    fails(confirm(team, 'ABC999999999'), /already recorded/);
    assert.equal(sql(`SELECT status,amount_paid::int,registration_plan FROM teams WHERE id='${team}'`), 'confirmed|499|team_pass');
    assert.equal(sql(`SELECT status,collection_method,collection_reference,invoice_number IS NOT NULL FROM payments WHERE order_id='cash_desk_${team}'`), 'success|upi|ABC123456789|t');
    assert.equal(sql(`SELECT count(*) FROM team_change_audit WHERE team_id='${team}' AND action LIKE 'offline_collection_%'`), '2');
    sql(prepare(other));
    fails(confirm(other), /UTR was already recorded/);
    sql("UPDATE event_config SET registration_close_at=now()-interval '1 second' WHERE edition_slug='2026';");
    fails(confirm(other,'ABC999999999'), /registration has closed/);
    assert.equal(sql(`SELECT status FROM teams WHERE id='${other}'`), 'pending_payment');
  } finally {
    execFileSync('dropdb', ['-h', host, database], { stdio: 'pipe' });
  }
});
