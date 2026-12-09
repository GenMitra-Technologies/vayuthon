import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const migration = name => readFileSync(new URL('../../supabase/migrations/' + name, import.meta.url), 'utf8');

export async function verifyBulkEmailQueue(run) {
  const profiles = Array.from({ length: 8 }, () => crypto.randomUUID());
  const [first, second, active, member, optedOut, unverified, staff, old] = profiles;
  const allRequestId = crypto.randomUUID(), selectedRequestId = crypto.randomUUID();
  await run(`
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz);
    CREATE TABLE public.profiles (id uuid PRIMARY KEY, email text, phone text, role text, created_at timestamptz);
    CREATE TABLE public.event_config (edition_slug text PRIMARY KEY, registration_open_at timestamptz);
    CREATE TABLE public.teams (id uuid PRIMARY KEY, edition_slug text, captain_user_id uuid, captain_email text,
      captain_phone text, status text, unsubscribed_from_reminders boolean);
    CREATE TABLE public.participants (team_id uuid, edition_slug text, user_id uuid, email text, phone text);
    CREATE TABLE public.staff_role_grants (profile_id uuid, role text);
    INSERT INTO public.event_config VALUES ('fixture', now() - interval '8 days'), ('other', now() - interval '8 days');
    INSERT INTO public.profiles VALUES
      ('${first}', 'first@example.test', '9123456781', 'participant', now()),
      ('${second}', 'second@example.test', '9123456782', 'captain', now()),
      ('${active}', 'active@example.test', '9123456783', 'participant', now()),
      ('${member}', 'member@example.test', '9123456784', 'participant', now()),
      ('${optedOut}', 'opted-out@example.test', '9123456785', 'participant', now()),
      ('${unverified}', 'unverified@example.test', '9123456786', 'participant', now()),
      ('${staff}', 'staff@example.test', '9123456787', 'admin', now()),
      ('${old}', 'old@example.test', '9123456788', 'participant', now() - interval '25 days');
    INSERT INTO auth.users SELECT id, email, CASE WHEN id = '${unverified}' THEN NULL ELSE now() END FROM public.profiles;
    INSERT INTO public.teams VALUES
      ('10000000-0000-4000-8000-000000000001', 'fixture', NULL, 'active@example.test', NULL, 'confirmed', false),
      ('10000000-0000-4000-8000-000000000002', 'fixture', NULL, 'opted-out@example.test', NULL, 'cancelled', true),
      ('10000000-0000-4000-8000-000000000003', 'other', '${second}', NULL, NULL, 'confirmed', false);
    INSERT INTO public.participants VALUES ('10000000-0000-4000-8000-000000000001', 'fixture', NULL, 'other@example.test', '+91 91234 56784');
  `);
  await run(migration('20261127140002_targeted_broadcasts.sql'));
  await run(migration('20261209190511_pending_squad_bulk_follow_up.sql'));
  const previewOrQueue = async (id, ids, digest = null) => JSON.parse(await run(`
    SET ROLE service_role;
    SELECT public.queue_pending_squad_follow_up('${id}', 'fixture', 'staff',
      ${ids ? `ARRAY[${ids.map(x => `'${x}'`).join(',')}]::uuid[]` : 'NULL'},
      ${digest ? `'${digest}'` : 'NULL'}, 'Title', 'Body', 'https://example.test/guide');
    RESET ROLE;
  `));
  const allPreview = await previewOrQueue(allRequestId, null);
  assert.equal(allPreview.count, 2, 'exclude other roles, old profiles, linked accounts, opt-outs and unverified emails');
  const selectedPreview = await previewOrQueue(selectedRequestId, [first, active, optedOut, unverified, staff]);
  assert.equal(selectedPreview.count, 1, 'skip selected accounts no longer eligible');
  assert.equal(await run('SELECT count(*) FROM public.targeted_broadcast_email;'), '0', 'preview never enqueues');

  await run(`UPDATE public.profiles SET email = 'changed@example.test' WHERE id = '${second}';
             UPDATE auth.users SET email = 'changed@example.test' WHERE id = '${second}';`);
  assert.deepEqual(await previewOrQueue(allRequestId, null, allPreview.digest), { changed: true }, 'a changed address invalidates a preview even at the same count');
  assert.equal(await run('SELECT count(*) FROM public.targeted_broadcasts;'), '0');
  const accepted = await previewOrQueue(selectedRequestId, [first, active], selectedPreview.digest);
  assert.deepEqual(accepted, { queued: true, count: 1 });
  assert.deepEqual(await previewOrQueue(selectedRequestId, [first, active], selectedPreview.digest), accepted, 'exact retry does not duplicate');
  assert.equal(await run('SELECT string_agg(email, \'|\') FROM public.targeted_broadcast_email;'), 'first@example.test');
  assert.equal(await run('SELECT count(*) FROM public.targeted_broadcast_dashboard;'), '0');

  await run(`UPDATE public.teams SET captain_user_id = '${first}' WHERE id = '10000000-0000-4000-8000-000000000001';`);
  assert.equal(await run("SELECT count(*) FROM public.pending_squad_follow_up_recipients('fixture', NULL, ARRAY['first@example.test']);"), '0', 'dispatch can skip newly linked accounts');
  assert.equal(await run("UPDATE public.targeted_broadcast_email SET status = 'skipped' RETURNING status;"), 'skipped');
  for (const role of ['anon', 'authenticated']) {
    assert.equal(await run(`SELECT has_function_privilege('${role}', 'public.pending_squad_follow_up_recipients(text,uuid[],text[])', 'EXECUTE');`), 'f');
    assert.equal(await run(`SELECT has_function_privilege('${role}', 'public.queue_pending_squad_follow_up(uuid,text,text,uuid[],text,text,text,text)', 'EXECUTE');`), 'f');
  }
}

test('pending squad bulk emails preview and queue only eligible accounts, without duplicate or public sends', async t => {
  const database = `pending_squad_email_${process.pid}`;
  try { execFileSync('createdb', ['-h', '/tmp', database], { stdio: 'pipe' }); }
  catch { t.skip('Local PostgreSQL unavailable'); return; }
  try {
    await verifyBulkEmailQueue(sql => execFileSync('psql', ['-X', '-h', '/tmp', '-d', database, '-v', 'ON_ERROR_STOP=1', '-Atq'], {
      input: sql, encoding: 'utf8',
    }).trim());
  } finally {
    execFileSync('dropdb', ['-h', '/tmp', '--if-exists', database], { stdio: 'pipe' });
  }
});
