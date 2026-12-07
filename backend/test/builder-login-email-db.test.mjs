import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

export const migration = readFileSync(new URL('../../supabase/migrations/20261207145500_verified_builder_login_email.sql', import.meta.url), 'utf8');
export const schema = `
  CREATE SCHEMA auth;
  CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz, email_change text);
  CREATE TABLE public.profiles(id uuid PRIMARY KEY, email text UNIQUE, role text, updated_at timestamptz DEFAULT now());
  CREATE TABLE public.teams(id integer PRIMARY KEY, captain_user_id uuid, captain_email text);
  CREATE TABLE public.participants(id integer PRIMARY KEY, user_id uuid, email text, guardian_email text);
  CREATE TABLE public.ambassadors(id integer PRIMARY KEY, auth_user_id uuid, email text, updated_at timestamptz DEFAULT now());
  INSERT INTO auth.users VALUES
    ('00000000-0000-4000-8000-000000000001', 'before@example.test', now(), ''),
    ('00000000-0000-4000-8000-000000000002', 'other@example.test', now(), '');
  INSERT INTO public.profiles(id,email,role) SELECT id,email,'captain' FROM auth.users;
  INSERT INTO public.teams VALUES (11,NULL,'before@example.test'), (12,'00000000-0000-4000-8000-000000000002','other@example.test');
  INSERT INTO public.participants VALUES
    (21,NULL,'before@example.test','guardian@example.test'),
    (22,'00000000-0000-4000-8000-000000000002','other@example.test','unchanged@example.test'),
    (23,NULL,'pending-member@example.test',NULL);
`;
export const assertions = `
DO $$
DECLARE owner uuid := '00000000-0000-4000-8000-000000000001';
BEGIN
  IF has_function_privilege('authenticated','public.builder_login_email_available(uuid,text)','EXECUTE')
     OR has_function_privilege('anon','public.builder_login_email_available(uuid,text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.builder_login_email_available(uuid,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Unexpected eligibility visibility';
  END IF;
  IF public.builder_login_email_available(owner, 'other@example.test')
     OR public.builder_login_email_available(owner, 'pending-member@example.test')
     OR NOT public.builder_login_email_available(owner, 'after@example.test') THEN
    RAISE EXCEPTION 'Incorrect collision check';
  END IF;

  UPDATE auth.users SET email_change = 'after@example.test' WHERE id = owner;
  IF (SELECT email FROM public.profiles WHERE id = owner) <> 'before@example.test'
     OR (SELECT captain_email FROM public.teams WHERE id = 11) <> 'before@example.test' THEN
    RAISE EXCEPTION 'Pending confirmation changed records';
  END IF;
  BEGIN
    UPDATE auth.users SET email = 'other@example.test' WHERE id = owner;
    RAISE EXCEPTION 'Taken address was accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Builder login email cannot be changed to this address.' THEN RAISE; END IF;
  END;
  IF (SELECT email FROM auth.users WHERE id = owner) <> 'before@example.test' THEN
    RAISE EXCEPTION 'Failed confirmation changed the Auth account';
  END IF;

  UPDATE auth.users SET email = 'after@example.test', email_change = '' WHERE id = owner;
  IF (SELECT email FROM public.profiles WHERE id = owner) <> 'after@example.test'
     OR NOT EXISTS (SELECT 1 FROM public.teams WHERE id = 11 AND captain_user_id = owner AND captain_email = 'after@example.test')
     OR NOT EXISTS (SELECT 1 FROM public.participants WHERE id = 21 AND user_id = owner AND email = 'after@example.test' AND guardian_email = 'guardian@example.test')
     OR NOT EXISTS (SELECT 1 FROM public.participants WHERE id = 22 AND email = 'other@example.test' AND guardian_email = 'unchanged@example.test') THEN
    RAISE EXCEPTION 'Confirmed identity change did not preserve the correct record links';
  END IF;
END $$;
`;

test('confirmed builder login email updates linked records but a pending or conflicting change does not', t => {
  const db = `vayuthon_builder_email_${process.pid}`;
  const run = (command, args, input) => execFileSync(command, ['-h', '/tmp', ...args], {
    input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
  });
  try { run('createdb', [db]); } catch { t.skip('Local PostgreSQL unavailable'); return; }
  try {
    run('psql', ['-X', '-d', db, '-v', 'ON_ERROR_STOP=1'], schema + migration + assertions);
  } finally { run('dropdb', [db]); }
});
