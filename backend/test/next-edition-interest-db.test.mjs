import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('interest records are service-only and deduplication is limited to the same source edition', t => {
  const host = process.env.PGHOST || '/tmp';
  const db = 'vayu_next_interest_' + process.pid;
  try { execFileSync('createdb', ['-h', host, db], { stdio: 'pipe' }); }
  catch { return t.skip('Local PostgreSQL unavailable'); }
  const sql = input => execFileSync('psql', ['-X', '-h', host, '-d', db, '-v', 'ON_ERROR_STOP=1', '-qAt'], {
    input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
  try {
    sql(readFileSync(new URL('../../supabase/migrations/20261214172012_next_edition_interest.sql', import.meta.url), 'utf8'));
    assert.equal(sql("SELECT relrowsecurity FROM pg_class WHERE oid='public.next_edition_interest'::regclass;"), 't');
    for (const role of ['anon', 'authenticated']) {
      assert.equal(sql("SELECT has_table_privilege('" + role + "','public.next_edition_interest','SELECT') OR has_table_privilege('" + role + "','public.next_edition_interest','INSERT');"), 'f');
    }
    assert.equal(sql("SELECT has_table_privilege('service_role','public.next_edition_interest','SELECT') AND has_table_privilege('service_role','public.next_edition_interest','INSERT') AND NOT has_table_privilege('service_role','public.next_edition_interest','UPDATE');"), 't');
    sql("SET ROLE service_role; INSERT INTO public.next_edition_interest (after_edition_slug,email,consent_notice_version) VALUES ('2026','one@example.test','v1'),('2026','one@example.test','v1'),('2027','one@example.test','v1') ON CONFLICT (after_edition_slug,email) DO NOTHING;");
    assert.equal(sql("SELECT count(*) FROM public.next_edition_interest WHERE email='one@example.test';"), '2');
    assert.equal(sql("SELECT count(*) FROM public.next_edition_interest WHERE after_edition_slug='2026';"), '1');
    assert.throws(() => sql("INSERT INTO public.next_edition_interest (after_edition_slug,email,consent_notice_version) VALUES ('2026','ONE@example.test','v1');"), /check constraint/);
  } finally {
    execFileSync('dropdb', ['-h', host, db], { stdio: 'pipe' });
  }
});
