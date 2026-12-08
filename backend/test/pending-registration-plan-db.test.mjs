import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

test('plan changes and first checkout serialize, preserving the paid plan and spot price snapshot', t => {
  const host = process.env.PGHOST || '/tmp';
  const database = `vayuthon_plan_${process.pid}`;
  try { execFileSync('createdb', ['-h', host, database], { stdio: 'pipe' }); }
  catch { return t.skip('Local PostgreSQL unavailable'); }
  const sql = input => execFileSync('psql', ['-h', host, '-d', database, '-v', 'ON_ERROR_STOP=1', '-qAt'],
    { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  const fails = (statement, message) => assert.throws(() => sql(statement), error => message.test(String(error.stderr)));
  try {
    sql(`CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now()); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$; CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$; CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT 'service_role'::text$$;`);
    const migrations = new URL('../../supabase/migrations/', import.meta.url);
    for (const name of readdirSync(migrations).sort()) sql(readFileSync(new URL(name, migrations), 'utf8'));
    const captain = crypto.randomUUID(), outsider = crypto.randomUUID(), team = crypto.randomUUID();
    sql(`UPDATE event_config SET registration_plans = '[{"id":"team_pass","name":"Team Pass","price":499,"mealsIncluded":false},{"id":"team_pass_meals","name":"Team Pass + Meals","price":1199,"mealsIncluded":true}]' WHERE edition_slug='2026';
      INSERT INTO auth.users(id,email) VALUES ('${captain}','plan-captain@example.test'),('${outsider}','plan-other@example.test');
      INSERT INTO teams(id,edition_slug,team_name,problem_statement_title,solution_medium,captain_name,captain_email,captain_phone,captain_user_id,status,registration_plan,original_price,spot_registration_surcharge,spot_team_pass_price,spot_team_pass_meals_price)
      VALUES ('${team}','2026','Plan fixture','Plan fixture challenge','software','Captain','plan-captain@example.test','9876543210','${captain}','pending_payment','team_pass',798,299,798,1349);`);
    const change = (actor, from = 'team_pass', to = 'team_pass_meals', amount = 1349) =>
      `SET ROLE service_role; SELECT public.change_pending_registration_plan('${team}','${actor}','plan-captain@example.test','${from}','${to}',${amount});`;
    const checkout = (plan, amount) =>
      `SET ROLE service_role; SELECT public.attach_first_registration_payment('${team}','${plan}','cashfree','fixture-plan-order',${amount},${amount * 100},'INR','fixture-receipt');`;
    for (const role of ['anon', 'authenticated']) {
      assert.equal(sql(`SELECT has_function_privilege('${role}', 'public.change_pending_registration_plan(uuid,uuid,text,text,text,numeric)', 'EXECUTE');`), 'f');
      assert.equal(sql(`SELECT has_function_privilege('${role}', 'public.attach_first_registration_payment(uuid,text,text,text,numeric,integer,text,text)', 'EXECUTE');`), 'f');
    }
    fails(change(outsider), /Only the squad captain/);
    fails(change(captain, 'team_pass', 'team_pass_meals', 1199), /price changed/);
    sql(change(captain));
    assert.equal(sql(`SELECT registration_plan,registration_plan_id,original_price::int,spot_registration_surcharge,status FROM teams WHERE id='${team}'`),
      'team_pass_meals|team_pass_meals|1349|150|pending_payment');
    assert.equal(sql(`SELECT count(*) FROM team_change_audit WHERE team_id='${team}' AND action='registration_plan_changed'`), '1');
    assert.equal(sql(`SELECT count(*) FROM payments WHERE team_id='${team}'`), '0');
    fails(checkout('team_pass', 798), /checkout changed/);
    sql(checkout('team_pass_meals', 1349));
    assert.equal(sql(`SELECT registration_plan,amount_subunits,spot_registration_surcharge FROM payments WHERE team_id='${team}'`),
      'team_pass_meals|134900|150');
    fails(change(captain, 'team_pass_meals', 'team_pass', 798), /while payment is pending/);
    sql(`UPDATE payments SET status='success' WHERE team_id='${team}'; UPDATE teams SET status='confirmed',amount_paid=1349 WHERE id='${team}';`);
    fails(change(captain, 'team_pass_meals', 'team_pass', 798), /while payment is pending/);

    // A second squad has a predating Cashfree checkout and Helpdesk link.
    const second = crypto.randomUUID();
    sql(`INSERT INTO teams(id,edition_slug,team_name,problem_statement_title,solution_medium,captain_name,captain_email,captain_phone,captain_user_id,status,registration_plan,original_price,checkout_started_at)
      VALUES ('${second}','2026','Cashfree fixture','Cashfree fixture challenge','software','Captain','plan-other@example.test','9876543210','${outsider}','pending_payment','team_pass',499,now());
      INSERT INTO payments(team_id,edition_slug,provider,order_id,amount,amount_subunits,currency,status,receipt)
      VALUES ('${second}','2026','cashfree','fixture-old-order',499,49900,'INR','created','fixture-old');
      INSERT INTO helpdesk_payment_links(token_hash,team_id,order_id,created_by,expires_at)
      VALUES (repeat('a',64),'${second}','fixture-old-order','${outsider}',now()+interval '1 hour');`);
    const retire = (orders, expectedPrice = 1199) => `SET ROLE service_role;
      SELECT public.change_registration_plan_after_cashfree('${second}','${outsider}','plan-other@example.test',
       'team_pass','team_pass_meals',${expectedPrice},ARRAY[${orders.map(id => "'" + id + "'").join(',')}]::text[]);`;
    for (const role of ['anon', 'authenticated']) {
      assert.equal(sql(`SELECT has_function_privilege('${role}', 'public.change_registration_plan_after_cashfree(uuid,uuid,text,text,text,numeric,text[])', 'EXECUTE');`), 'f');
    }
    fails(retire(['unrelated-order']), /existing checkout changed/);
    fails(retire(['fixture-old-order'], 999), /price changed/);
    assert.equal(sql("SELECT status,plan_change_retired_at IS NULL FROM payments WHERE order_id='fixture-old-order';"), 'created|t');
    assert.equal(sql("SELECT revoked_at IS NULL FROM helpdesk_payment_links WHERE order_id='fixture-old-order';"), 't');
    sql(retire(['fixture-old-order']));
    assert.equal(sql("SELECT status,plan_change_retired_at IS NOT NULL FROM payments WHERE order_id='fixture-old-order';"), 'failed|t');
    assert.equal(sql("SELECT revoked_at IS NOT NULL FROM helpdesk_payment_links WHERE order_id='fixture-old-order';"), 't');
    assert.equal(sql(`SELECT status,original_price::int FROM teams WHERE id='${second}';`), 'pending_payment|1199');
    fails(`INSERT INTO payments(team_id,edition_slug,provider,order_id,amount,amount_subunits,currency,status,receipt)
      VALUES ('${second}','2026','cashfree','fixture-stale-retry',499,49900,'INR','created','fixture-stale');`, /checkout changed/);
    sql(`SET ROLE service_role; SELECT public.attach_first_registration_payment('${second}','team_pass_meals','cashfree','fixture-new-order',1199,119900,'INR','fixture-new');`);
    assert.equal(sql("SELECT status,amount_subunits,registration_plan FROM payments WHERE order_id='fixture-new-order';"), 'created|119900|team_pass_meals');
  } finally {
    execFileSync('dropdb', ['-h', host, database], { stdio: 'pipe' });
  }
});
