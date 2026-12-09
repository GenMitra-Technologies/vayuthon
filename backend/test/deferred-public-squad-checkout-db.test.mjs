import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

test('a saved public squad owes the quoted price, with no order until checkout', t => {
  const host = process.env.PGHOST || '/tmp';
  const database = `vayuthon_defer_${process.pid}`;
  try { execFileSync('createdb', ['-h', host, database], { stdio: 'pipe' }); }
  catch { return t.skip('Local PostgreSQL unavailable'); }
  const sql = input => execFileSync('psql', ['-h', host, '-d', database, '-v', 'ON_ERROR_STOP=1', '-qAt'],
    { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  try {
    sql(`CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now()); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$; CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$; CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT 'service_role'::text$$;`);
    const migrations = new URL('../../supabase/migrations/', import.meta.url);
    for (const name of readdirSync(migrations).sort()) sql(readFileSync(new URL(name, migrations), 'utf8'));
    sql(`UPDATE event_config
      SET status='REGISTRATION_OPEN',registration_open_at=NULL,registration_close_at=NULL,min_team_size=1,max_team_size=5,public_checkout_enabled=true,
          registration_plans = '[{"id":"team_pass","name":"Team Pass","active":true,"price":499,"mealsIncluded":false},{"id":"team_pass_meals","name":"Team Pass + Meals","active":true,"price":1199,"mealsIncluded":true}]'
      WHERE edition_slug='2026';
      INSERT INTO discount_coupons(edition_slug,code,discount_type,discount_value,eligibility)
      VALUES ('2026','PARTIAL','fixed',200,'anyone'),('2026','FREE','fixed',499,'anyone');`);
    const create = (name, fee, discount, reservation, hardware = null) => {
      const email = `${name}@example.test`;
      const participants = JSON.stringify([{
        name: 'Fixture Captain', email, phone: '9876543210', college: '', degree: '',
        graduation_year: null, is_captain: true, participant_status: 'independent',
      }]);
      if (reservation) {
        const code = fee === 0 ? 'FREE' : 'PARTIAL';
        sql(`SELECT reserve_discount_coupon('2026','${code}','${email}','${name}','${reservation}',499);`);
      }
      return JSON.parse(sql(`SET ROLE service_role;
        SELECT create_deferred_public_team('2026','${name}','A fixture project','${hardware ? 'hardware' : 'software'}',
        'Fixture Captain','${email}','9876543210',TRUE,'${participants}',${fee},
        ${fee === 0 ? "'"+reservation+"'" : 'NULL'},'${fee === 0 ? 'free_exemption' : 'cashfree'}','team_pass',499,${discount},
        ${reservation ? "'"+reservation+"'" : 'NULL'},${hardware ? "'"+hardware+"'" : 'NULL'});`));
    };
    const checkout = (id, order, amount) => sql(`SET ROLE service_role;
      SELECT attach_first_registration_payment('${id}','team_pass','cashfree','${order}',${amount},${amount * 100},'INR','receipt');`);

    assert.equal(sql(`SELECT has_function_privilege('authenticated','public.create_deferred_public_team(text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric,text,text)','EXECUTE');`), 'f');
    assert.equal(sql(`SELECT has_function_privilege('anon','public.create_deferred_public_team(text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric,text,text)','EXECUTE');`), 'f');

    const plain = create('plain-fixture', 499, 0, null, 'Fixture hardware notes');
    assert.equal(plain.status, 'pending_payment');
    assert.equal(sql(`SELECT checkout_started_at IS NULL, public_checkout_deferred, hardware_details, (SELECT count(*) FROM participants WHERE team_id=teams.id),
      (SELECT count(*) FROM payments WHERE team_id=teams.id) FROM teams WHERE id='${plain.team_id}';`), 't|t|Fixture hardware notes|1|0');
    checkout(plain.team_id, 'checkout-plain', 499);
    assert.equal(sql(`SELECT amount_subunits FROM payments WHERE order_id='checkout-plain';`), '49900');

    const coupon = create('coupon-fixture', 299, 200, 'coupon_partial');
    assert.equal(sql(`SELECT original_price::int,coupon_discount::int,deferred_coupon_reservation_id, checkout_started_at IS NULL
      FROM teams WHERE id='${coupon.team_id}';`), '499|200|coupon_partial|t');
    assert.equal(sql(`SELECT count(*) FROM payments WHERE team_id='${coupon.team_id}';`), '0');
    assert.throws(() => checkout(coupon.team_id, 'checkout-wrong', 499), /checkout changed/);
    checkout(coupon.team_id, 'checkout-discounted', 299);
    assert.equal(sql(`SELECT p.amount_subunits,p.discount_amount::int,r.status FROM payments p
      JOIN discount_coupon_redemptions r ON r.payment_order_id=p.order_id WHERE p.order_id='checkout-discounted';`), '29900|200|reserved');

    const expired = create('expired-fixture', 299, 200, 'coupon_expired');
    sql(`UPDATE discount_coupon_redemptions SET status='released' WHERE payment_order_id='coupon_expired';`);
    assert.throws(() => checkout(expired.team_id, 'checkout-expired', 299), /saved coupon is no longer available/);
    assert.equal(sql(`SELECT checkout_started_at IS NULL,deferred_coupon_reservation_id,(SELECT count(*) FROM payments WHERE team_id=teams.id)
      FROM teams WHERE id='${expired.team_id}'`), 't|coupon_expired|0');

    const free = create('free-fixture', 0, 499, 'coupon_free');
    assert.equal(free.status, 'confirmed');
    assert.equal(sql(`SELECT p.provider,p.amount_subunits,p.discount_amount::int,r.status FROM payments p
      JOIN discount_coupon_redemptions r ON r.payment_order_id=p.order_id WHERE p.team_id='${free.team_id}';`), 'free_exemption|0|499|redeemed');
  } finally {
    execFileSync('dropdb', ['-h', host, database], { stdio: 'pipe' });
  }
});
