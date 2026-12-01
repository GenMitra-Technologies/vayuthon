import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readdirSync,readFileSync} from 'node:fs';
test('database capacity guard counts confirmed and checked-in, ignores pending, and preserves in-flight confirmations',async t=>{
 const database=`vayuthon_capacity_${process.pid}`;const args=['-h','/tmp','-d',database,'-v','ON_ERROR_STOP=1','-At','-q'];
 const run=sql=>execFileSync('psql',args,{input:sql,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
 try{execFileSync('createdb',['-h','/tmp',database],{stdio:'pipe'});}catch{t.skip('Local PostgreSQL unavailable');return;}
 try{
 run(`CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now());CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$;CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT 'service_role'::text$$;`);
 for(const file of readdirSync(new URL('../../supabase/migrations/',import.meta.url)).sort())run(readFileSync(new URL(`../../supabase/migrations/${file}`,import.meta.url),'utf8'));
 const insert=(name,status='pending_payment')=>`INSERT INTO public.teams(edition_slug,team_name,problem_statement_title,captain_name,captain_email,captain_phone,status,registration_plan)VALUES('2026','${name}','Useful project','Captain','${name}@example.test','9876543210','${status}','team_pass');`;
 run(`UPDATE public.event_config SET squad_registration_limit=1 WHERE edition_slug='2026';`);
 run(insert('pending-a')+insert('pending-b'));
 run(`UPDATE teams SET status='confirmed' WHERE team_name='pending-a';`);
 assert.throws(()=>run(insert('blocked')),/confirmed-squad limit/);
 run(`UPDATE teams SET status='confirmed' WHERE team_name='pending-b';`);
 assert.equal(run(`SELECT count(*) FROM teams WHERE status='confirmed'`),'2');
 run(`UPDATE teams SET status='cancelled';`);run(insert('checked','checked_in'));
 assert.throws(()=>run(insert('blocked-again')),/confirmed-squad limit/);
 run(`UPDATE event_config SET squad_registration_limit=NULL;`);run(insert('unlimited'));
 assert.equal(run(`SELECT has_function_privilege('anon','guard_squad_registration_capacity()','EXECUTE')`),'f');
 assert.throws(()=>run(`UPDATE event_config SET squad_registration_limit=0`),/check constraint/);
 // Competing immediately confirmed registrations cannot both take the last place.
 run(`UPDATE teams SET status='cancelled';UPDATE event_config SET squad_registration_limit=1;`);
 const asyncExec = promisify(execFile);
 const results = await Promise.allSettled(['race-a','race-b'].map(name => asyncExec('psql', [...args, '-c', insert(name,'confirmed')])));
 assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
 assert.equal(run(`SELECT count(*) FROM teams WHERE status='confirmed'`), '1');
 await t.test('spot plans lock the checkout amount and meals upgrade price', () => {
   run(`UPDATE event_config SET squad_registration_limit = NULL, min_team_size = 1,
     spot_registration_enabled = true, spot_registration_payment_mode = 'both',
     public_checkout_enabled = true, enabled_payment_gateways = '["razorpay"]',
     spot_registration_surcharge_mode = 'per_plan', spot_team_pass_surcharge = 299,
     spot_team_pass_meals_surcharge = 449 WHERE edition_slug = '2026';`);
   const register = (name, plan, price, provider, base = 798, meals = 1648) =>
     `SET ROLE service_role; SELECT create_priced_spot_team(
       '2026', '${name}', 'Useful project', 'software', 'Captain',
       '${name}@example.test', '9876543210', true,
       '[{"name":"Captain","email":"${name}@example.test","phone":"9876543210","is_captain":true}]',
       ${price}, 'order-${name}', '${provider}', '${plan}', ${base}, ${meals});`;
   assert.throws(() => run(register('stale-spot', 'team_pass', 499, 'cash_on_site')), /Spot prices changed/);
   assert.throws(() => run(register('disabled-spot', 'team_pass', 798, 'cashfree')), /gateway is not enabled/);
   const base = JSON.parse(run(register('spot-base', 'team_pass', 798, 'cash_on_site')));
   const meals = JSON.parse(run(register('spot-meals', 'team_pass_meals', 1648, 'razorpay')));
   assert.equal(base.status, 'pending_payment');
   assert.equal(meals.status, 'pending_payment');
   const upgrade = `SET ROLE service_role; SELECT upgrade_team_registration_plan('${base.team_id}', NULL);`;
   assert.throws(() => run(upgrade), /Confirm the original spot payment/);
   run(`UPDATE event_config SET spot_registration_surcharge_mode = 'shared', spot_registration_surcharge = 0 WHERE edition_slug = '2026';`);
   const samePrice = JSON.parse(run(register('spot-online-rate', 'team_pass', 499, 'cash_on_site', 499, 1199)));
   assert.equal(samePrice.status, 'pending_payment');
   assert.equal(run("SELECT amount_subunits, spot_registration_surcharge FROM payments WHERE order_id = 'order-spot-meals';"), '164800|449');
   run(`SET ROLE service_role;
     INSERT INTO payments(team_id, edition_slug, provider, order_id, amount, amount_subunits, currency, receipt)
     VALUES ('${meals.team_id}', '2026', 'razorpay', 'retry-spot-meals', 1648, 164800, 'INR', 'retry-spot');`);
   assert.equal(run("SELECT registration_plan, spot_registration_surcharge FROM payments WHERE order_id = 'retry-spot-meals';"), 'team_pass_meals|449');
   run(`SET ROLE service_role; SELECT confirm_gateway_payment('retry-spot-meals', 'spot-gateway-payment', NULL, 164800, 'INR');
     SELECT confirm_on_site_payment('order-spot-base', 'staff', 'upi', 'UTR123456');`);
   const request = JSON.parse(run(upgrade));
   assert.equal(request.balanceDue, 700);
   assert.equal(request.originalPrice, 1498);
   assert.equal(run(`SELECT amount::integer, spot_registration_surcharge FROM payments WHERE order_id = '${request.paymentOrderId}';`), '700|0');
   run(`SET ROLE service_role; SELECT confirm_on_site_payment('${request.paymentOrderId}', 'staff', 'cash', NULL);`);
   assert.equal(run(`SELECT registration_plan, registration_plan_id, original_price::integer, amount_paid::integer
     FROM teams WHERE id = '${base.team_id}';`), 'team_pass_meals|team_pass_meals|1498|1498');
   assert.equal(run(`SELECT registration_plan, status FROM teams WHERE id = '${meals.team_id}';`), 'team_pass_meals|confirmed');
 });

 await t.test('payment confirmations are atomic and idempotent', async () => {
   run("UPDATE public.event_config SET squad_registration_limit = NULL WHERE edition_slug = '2026';");
   run(insert('gateway-capture') + insert('onsite-capture'));
   run(`INSERT INTO public.payments(team_id, edition_slug, provider, order_id, amount, amount_subunits, currency, receipt)
     SELECT id, edition_slug, 'razorpay', 'atomic-gateway', 499, 49900, 'INR', 'atomic-gateway'
     FROM public.teams WHERE team_name = 'gateway-capture';
     INSERT INTO public.payments(team_id, edition_slug, provider, order_id, amount, amount_subunits, currency, receipt)
     SELECT id, edition_slug, 'cash_on_site', 'cash_atomic', 499, 49900, 'INR', 'cash_atomic'
     FROM public.teams WHERE team_name = 'onsite-capture';`);
   for (const name of ['confirm_gateway_payment(text,text,text,bigint,text)', 'confirm_on_site_payment(text,text,text,text)']) {
     assert.equal(run(`SELECT has_function_privilege('anon', '${name}', 'EXECUTE')`), 'f');
   }

   const gateway = `SET ROLE service_role; SELECT public.confirm_gateway_payment('atomic-gateway', 'payment', NULL, 49900, 'INR');`;
   run(`CREATE FUNCTION public.reject_test_confirmation() RETURNS trigger LANGUAGE plpgsql AS $$
     BEGIN
       IF NEW.team_name = 'gateway-capture' THEN RAISE EXCEPTION 'Test confirmation failure'; END IF;
       RETURN NEW;
     END;
     $$;
     CREATE TRIGGER reject_test_confirmation BEFORE UPDATE ON public.teams
       FOR EACH ROW EXECUTE FUNCTION public.reject_test_confirmation();`);
   assert.throws(() => run(gateway), /Test confirmation failure/);
   assert.equal(run(`SELECT status FROM public.payments WHERE order_id = 'atomic-gateway'`), 'created');
   run('DROP TRIGGER reject_test_confirmation ON public.teams;');

   const confirmations = await Promise.all([1, 2].map(() => asyncExec('psql', [...args, '-c', gateway])));
   assert.deepEqual(confirmations.map(({ stdout }) => JSON.parse(stdout).duplicate).sort(), [false, true]);
   assert.equal(run(`SELECT status FROM public.teams WHERE team_name = 'gateway-capture'`), 'confirmed');

   const cash = (reference) => `SET ROLE service_role; SELECT public.confirm_on_site_payment('cash_atomic', 'staff', 'upi', '${reference}');`;
   assert.equal(JSON.parse(run(cash('UTR123456'))).duplicate, false);
   assert.equal(JSON.parse(run(cash('UTR654321'))).duplicate, true);
   assert.equal(run(`SELECT collection_reference FROM public.payments WHERE order_id = 'cash_atomic'`), 'UTR123456');
   assert.equal(run(`SELECT status FROM public.teams WHERE team_name = 'onsite-capture'`), 'confirmed');
 });

 await t.test('refunds reconcile net squad payments and concurrent retries count once', async () => {
   run(insert('refund-squad'));
   run(`INSERT INTO public.payments(team_id, edition_slug, provider, order_id, amount, amount_subunits, currency, receipt)
     SELECT id, edition_slug, 'cashfree', 'refund-gateway', 499, 49900, 'INR', 'refund-gateway'
     FROM public.teams WHERE team_name = 'refund-squad';
     INSERT INTO public.payments(team_id, edition_slug, provider, order_id, amount, amount_subunits, currency, receipt)
     SELECT id, edition_slug, 'cash_on_site', 'refund-cash', 700, 70000, 'INR', 'refund-cash'
     FROM public.teams WHERE team_name = 'refund-squad';`);

   const refund = (reference, amount) =>
     `SET ROLE service_role; SELECT public.record_gateway_refund('cashfree', 'refund-gateway', '${reference}', ${amount}, 'INR');`;
   const balance = () => Number(run("SELECT amount_paid FROM public.teams WHERE team_name = 'refund-squad'"));
   assert.equal(run("SELECT has_function_privilege('authenticated', 'record_gateway_refund(text,text,text,bigint,text)', 'EXECUTE')"), 'f');
   assert.equal(run("SELECT has_table_privilege('anon', 'public.gateway_refunds', 'SELECT')"), 'f');

   const deliveries = await Promise.all([1, 2].map(() => asyncExec('psql', [...args, '-c', refund('refund-a', 20000)])));
   assert.deepEqual(deliveries.map(({ stdout }) => JSON.parse(stdout).duplicate).sort(), [false, true]);

   // A capture delivered late sees the refund already recorded.
   run("SET ROLE service_role; SELECT public.confirm_gateway_payment('refund-gateway', 'provider-payment', NULL, 49900, 'INR');");
   assert.equal(balance(), 299);
   assert.throws(() => run(refund('refund-over', 30000)), /Refund total exceeds/);
   assert.equal(run("SELECT count(*) FROM public.gateway_refunds"), '1');

   run("SET ROLE service_role; SELECT public.confirm_on_site_payment('refund-cash', 'staff', 'cash', NULL);");
   assert.equal(balance(), 999);
   assert.equal(JSON.parse(run(refund('refund-b', 29900))).paymentStatus, 'refunded');
   assert.equal(balance(), 700);
   assert.equal(run("SELECT refunded_subunits FROM public.payments WHERE order_id = 'refund-gateway'"), '49900');
 });

 await t.test('cancellation and confirmation cannot both process the same upgrade', async () => {
   run(insert('upgrade-race', 'confirmed'));
   run("UPDATE public.teams SET registration_plan = 'team_pass', amount_paid = 499 WHERE team_name = 'upgrade-race';");
   const teamId = run("SELECT id FROM public.teams WHERE team_name = 'upgrade-race';");
   const orderId = JSON.parse(run(`SET ROLE service_role; SELECT public.upgrade_team_registration_plan('${teamId}', NULL);`)).paymentOrderId;
   const cancel = `SET ROLE service_role; SELECT public.cancel_registration_plan_upgrade('${teamId}', '${orderId}', NULL);`;
   const confirm = `SET ROLE service_role; SELECT public.confirm_on_site_payment('${orderId}', 'staff', 'cash', NULL);`;

   assert.equal(run("SELECT has_function_privilege('authenticated', 'cancel_registration_plan_upgrade(uuid,text,uuid)', 'EXECUTE')"), 'f');
   const [cancellation, confirmation] = await Promise.allSettled(
     [cancel, confirm].map(sql => asyncExec('psql', [...args, '-c', sql])),
   );
   assert.equal([cancellation, confirmation].filter(result => result.status === 'fulfilled').length, 1);

   const cancelled = cancellation.status === 'fulfilled';
   assert.equal(run(`SELECT status FROM public.payments WHERE order_id = '${orderId}'`), cancelled ? 'cancelled' : 'success');
   assert.equal(run(`SELECT registration_plan FROM public.teams WHERE id = '${teamId}'`), cancelled ? 'team_pass' : 'team_pass_meals');
   if (cancelled) {
     run(cancel);
     assert.throws(() => run(confirm), /can no longer be confirmed/);
     assert.equal(run(`SELECT count(*) FROM public.team_change_audit WHERE team_id = '${teamId}' AND action = 'registration_plan_upgrade_cancelled'`), '1');
   } else {
     assert.throws(() => run(cancel), /Only a pending upgrade/);
   }
 });

 }finally{execFileSync('dropdb',['-h','/tmp',database],{stdio:'pipe'});}
});
