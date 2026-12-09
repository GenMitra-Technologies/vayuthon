import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('manual CRM migration is service-only and cannot reserve a signup identity', t => {
  const database = `vayuthon_crm_manual_${process.pid}`;
  const run = sql => execFileSync('psql', ['-X','-h','/tmp','-d',database,'-v','ON_ERROR_STOP=1','-Atq'],
    { input:sql, encoding:'utf8', stdio:['pipe','pipe','pipe'] }).trim();
  try { execFileSync('createdb',['-h','/tmp',database],{stdio:'pipe'}); }
  catch { t.skip('Local PostgreSQL unavailable'); return; }
  try {
    run(`CREATE SCHEMA auth;
      CREATE TABLE auth.users (id uuid PRIMARY KEY, email text UNIQUE, phone text UNIQUE);
      CREATE TABLE public.profiles (id uuid PRIMARY KEY);
      CREATE TABLE public.colleges (id uuid PRIMARY KEY);
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;`);
    run(readFileSync(new URL('../../supabase/migrations/20261209164700_crm_manual_leads.sql',import.meta.url),'utf8'));
    assert.equal(run("SELECT relrowsecurity FROM pg_class WHERE oid='public.crm_manual_leads'::regclass"),'t');
    for (const role of ['anon','authenticated']) {
      assert.equal(run(`SELECT has_table_privilege('${role}','public.crm_manual_leads','SELECT,INSERT,UPDATE,DELETE')`),'f');
    }
    assert.equal(run("SELECT has_table_privilege('service_role','public.crm_manual_leads','DELETE')"),'f');
    assert.equal(run(`SET ROLE service_role; INSERT INTO public.crm_manual_leads (edition_slug,name,mobile)
      VALUES ('2026','Fixture','9876543201') RETURNING stage,email IS NULL,organization IS NULL;`),'new|t|t');
    assert.throws(()=>run("INSERT INTO public.crm_manual_leads (edition_slug,name,mobile) VALUES ('2026','Other','9876543201')"));
    assert.throws(()=>run("INSERT INTO public.crm_manual_leads (edition_slug,name,mobile) VALUES ('2026','Bad','1234567890')"));
    assert.equal(run("INSERT INTO auth.users VALUES (gen_random_uuid(),'signup@example.test','9876543201') RETURNING phone"),'9876543201');
    assert.equal(run("INSERT INTO public.crm_manual_leads (edition_slug,name,mobile) VALUES ('2027','Other edition','9876543201') RETURNING edition_slug"),'2027');
    assert.throws(()=>run("UPDATE public.crm_manual_leads SET follow_up_time='12:00'"));
  } finally { execFileSync('dropdb',['-h','/tmp','--if-exists',database],{stdio:'pipe'}); }
});
