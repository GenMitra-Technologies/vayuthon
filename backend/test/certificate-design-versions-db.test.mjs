import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('named certificate designs are private immutable snapshots, separate from the active template', t => {
  const database = 'vayuthon_cert_snapshots_' + process.pid;
  const run = input => execFileSync('psql', ['-X', '-h', '/tmp', '-d', database, '-v', 'ON_ERROR_STOP=1', '-qAt'], {
    input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
  try { execFileSync('createdb', ['-h', '/tmp', database], { stdio: 'pipe' }); }
  catch { t.skip('Local PostgreSQL unavailable'); return; }
  try {
    run("create table public.event_config (edition_slug text primary key, certificate_template jsonb); insert into public.event_config values ('2026', '{\"live\":true}'), ('another', '{}');");
    run(readFileSync(new URL('../../supabase/migrations/20261216124801_certificate_design_versions.sql', import.meta.url), 'utf8'));
    run("set role service_role; insert into public.certificate_design_versions (edition_slug,name,kind,design) values ('2026','Print proof','participant','{\"elements\":[]}'), ('another','Different edition','winner','{\"elements\":[]}');");
    assert.equal(run("set role service_role; select name from public.certificate_design_versions where edition_slug='2026' and kind='participant';"), 'Print proof');
    assert.equal(run("select certificate_template::text from public.event_config where edition_slug='2026';"), '{"live": true}');
    assert.throws(() => run('set role service_role; delete from public.certificate_design_versions;'), /permission denied/);
    assert.throws(() => run("set role service_role; update public.certificate_design_versions set name='Changed';"), /permission denied/);
    assert.throws(() => run('set role anon; select * from public.certificate_design_versions;'), /permission denied/);
    assert.throws(() => run('set role authenticated; select * from public.certificate_design_versions;'), /permission denied/);
    assert.throws(() => run("set role service_role; insert into public.certificate_design_versions (edition_slug,name,kind,design) values ('2026','Bad draft','participant','{}');"), /check constraint/);
  } finally { execFileSync('dropdb', ['-h', '/tmp', database], { stdio: 'pipe' }); }
});
