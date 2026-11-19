/**
 * Seed a test ambassador user on staging Supabase.
 * Run with: node seed_test_ambassador.mjs
 */
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://odxsdpwimjoopwvqzfog.supabase.co';
const SERVICE_ROLE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9keHNkcHdpbWpvb3B3dnF6Zm9nIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc5MjA4NDY2NCwiZXhwIjoyMTA3NjYwNjY0fQ.PbHfN78WzWUFvNGvd2IVWeVkIjDW5KQyCIQmxZ6ASp0';

const TEST_EMAIL    = 'testambassador@vayuthon.test';
const TEST_PASSWORD = 'VayuthonAmb@2026!';
const TEST_NAME     = 'Test Ambassador';
const REFERRAL_CODE = 'TESTAMB2026';
const EDITION_SLUG  = '2026';

const client = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function run() {
  console.log('⏳ Seeding test ambassador...\n');

  // ── 1. Create / fetch auth user ──────────────────────────────────────────
  let authUserId;
  const { data: existing } = await client.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const existingUser = (existing?.users || []).find(u => u.email?.toLowerCase() === TEST_EMAIL);

  if (existingUser) {
    console.log(`ℹ️  Auth user already exists: ${existingUser.id}`);
    authUserId = existingUser.id;
    // Update password to known value
    const { error: pwErr } = await client.auth.admin.updateUserById(authUserId, {
      password: TEST_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: TEST_NAME },
    });
    if (pwErr) throw new Error(`Password update failed: ${pwErr.message}`);
    console.log('   ✓ Password reset to test value');
  } else {
    const { data: created, error: createErr } = await client.auth.admin.createUser({
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: TEST_NAME },
    });
    if (createErr) throw new Error(`Auth createUser failed: ${createErr.message}`);
    authUserId = created.user.id;
    console.log(`✅ Auth user created: ${authUserId}`);
  }

  // ── 2. Upsert profiles row with role = 'ambassador' ──────────────────────
  const { error: profileErr } = await client.from('profiles').upsert(
    { id: authUserId, email: TEST_EMAIL, full_name: TEST_NAME, role: 'ambassador', updated_at: new Date().toISOString() },
    { onConflict: 'id' }
  );
  if (profileErr) throw new Error(`Profile upsert failed: ${profileErr.message}`);
  console.log('   ✓ profiles row upserted (role = ambassador)');

  // ── 3. Check for existing ambassador record ───────────────────────────────
  const { data: existingAmb } = await client.from('ambassadors')
    .select('id,status,referral_code')
    .eq('email', TEST_EMAIL)
    .maybeSingle();

  if (existingAmb) {
    // Update to approved + link auth_user_id
    const { error: updErr } = await client.from('ambassadors').update({
      status: 'approved',
      auth_user_id: authUserId,
      referral_code: existingAmb.referral_code || REFERRAL_CODE,
      updated_at: new Date().toISOString(),
    }).eq('id', existingAmb.id);
    if (updErr) throw new Error(`Ambassador update failed: ${updErr.message}`);
    console.log(`   ✓ Existing ambassador record approved & linked (id: ${existingAmb.id})`);
  } else {
    // Insert fresh ambassador record
    const { data: inserted, error: insErr } = await client.from('ambassadors').insert({
      edition_slug: EDITION_SLUG,
      name: TEST_NAME,
      email: TEST_EMAIL,
      phone: '9000000000',
      type: 'student_ambassador',
      college: 'VAYUTHON Test College',
      year: '3rd Year',
      status: 'approved',
      auth_user_id: authUserId,
      referral_code: REFERRAL_CODE,
      terms_accepted: true,
      terms_version: '2026-11-09-v1',
      social_handles: {},
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).select('id').single();
    if (insErr) throw new Error(`Ambassador insert failed: ${insErr.message}`);
    console.log(`   ✓ Ambassador record created (id: ${inserted.id})`);
  }

  console.log('\n🎉 Test ambassador ready!\n');
  console.log('─────────────────────────────────────────');
  console.log(`  Email    : ${TEST_EMAIL}`);
  console.log(`  Password : ${TEST_PASSWORD}`);
  console.log(`  Role     : ambassador`);
  console.log(`  Ref code : ${REFERRAL_CODE}`);
  console.log('─────────────────────────────────────────');
  console.log('  Login at : https://vayuthon.genmitra.com/login');
  console.log('  Hub at   : https://vayuthon.genmitra.com/ambassadors/me');
  console.log('─────────────────────────────────────────\n');
}

run().catch(err => { console.error('❌', err.message); process.exit(1); });
