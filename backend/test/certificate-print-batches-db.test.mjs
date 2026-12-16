import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('blank certificate codes are unique, edition bounded, and permanently linked only to active issued certificates', (t) => {
  const database = `vayuthon_preprint_${process.pid}`;
  const run = (input) => execFileSync('psql', ['-X', '-h', '/tmp', '-d', database, '-v', 'ON_ERROR_STOP=1', '-qAt'], {
    input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
  try { execFileSync('createdb', ['-h', '/tmp', database], { stdio: 'pipe' }); }
  catch { t.skip('Local PostgreSQL unavailable'); return; }
  const admin = sql => run('SET ROLE service_role; ' + sql);
  const batch = '30842a8e-7041-46ee-ba0e-e5ebc09eb9b6';
  const otherBatch = '5691f157-4652-4246-ad38-04fff9e3ba87';
  const version = 'a922458c-e91b-47c3-8bc8-9033fabbb025';
  try {
    run(`
      CREATE TABLE public.event_config (edition_slug text PRIMARY KEY, certificate_template jsonb);
      INSERT INTO public.event_config VALUES ('2026','{"participant":{"title":"P"},"winner":{"title":"W"}}'), ('other', NULL);
      CREATE TABLE public.verifiable_credentials (
        id text PRIMARY KEY, edition_slug text NOT NULL REFERENCES public.event_config(edition_slug),
        recipient_name text NOT NULL, recipient_email text NOT NULL, award_title text,
        squad_name text, role text NOT NULL, metadata jsonb
      );
      INSERT INTO public.verifiable_credentials VALUES
        ('VAYU-PARTICIPANT','2026','Ananya Fixture','person@example.test','Participation','Team A','participant',NULL),
        ('VAYU-WINNER','2026','Win Fixture','winner@example.test','Winner','Team A','winner',NULL),
        ('VAYU-REVOKED','2026','Revoked Fixture','revoked@example.test','Participation','Team A','participant','{"revoked_at":"now"}'),
        ('VAYU-OTHER','other','Other Fixture','other@example.test','Participation','Team B','participant',NULL);
      CREATE TABLE public.certificate_design_versions(id uuid PRIMARY KEY, edition_slug text, kind text, design jsonb);
      INSERT INTO public.certificate_design_versions VALUES ('${version}','2026','winner','{"title":"Saved winner"}');
    `);
    run(readFileSync(new URL('../../supabase/migrations/20261216130100_certificate_print_batches.sql', import.meta.url), 'utf8'));
    const create = (id = batch, qty = 2) => `SELECT public.create_certificate_print_batch('${id}','2026','Batch 1','participant',${qty},NULL,'admin');`;
    const first = JSON.parse(admin(create()));
    assert.deepEqual(JSON.parse(admin(create())), first);
    assert.throws(() => admin(create(batch, 3)), /already in use/);
    assert.equal(admin(`SELECT template->>'title' FROM public.certificate_print_batches WHERE id='${batch}';`), 'P');
    assert.equal(admin(`SELECT template_is_variant FROM public.certificate_print_batches WHERE id='${batch}';`), 't');
    run(`UPDATE public.event_config SET certificate_template='{"title":"Changed"}' WHERE edition_slug='2026';`);
    assert.equal(admin(`SELECT template->>'title' FROM public.certificate_print_batches WHERE id='${batch}';`), 'P');
    admin(`SELECT public.create_certificate_print_batch('${otherBatch}','2026','Winners','winner',1,'${version}','admin');`);
    assert.equal(admin(`SELECT template->>'title' FROM public.certificate_print_batches WHERE id='${otherBatch}';`), 'Saved winner');
    const [code,second] = admin(`SELECT code FROM public.certificate_print_cards WHERE batch_id='${batch}' ORDER BY ordinal;`).split('\n');
    assert.match(code,/^VAY-P-[0-9A-F]{20}$/);
    assert.notEqual(code,second);
    assert.equal(admin('SELECT count(*) FROM public.certificate_print_cards WHERE credential_id IS NOT NULL;'), '0');
    assert.throws(() => run('SET ROLE anon; SELECT code FROM public.certificate_print_cards;'), /permission denied/);
    assert.throws(() => run('SET ROLE authenticated; '+create()), /permission denied/);
    assert.throws(() => admin(`UPDATE public.certificate_print_cards SET credential_id='VAYU-PARTICIPANT' WHERE code='${code}';`), /permission denied/);
    const assign = (id, printed = code, edition = '2026') => `SELECT public.assign_certificate_print_card('${edition}','${batch}','${printed}','${id}','admin');`;
    assert.throws(() => admin(assign('VAYU-OTHER')), /active issued/);
    assert.throws(() => admin(assign('VAYU-WINNER')), /active issued/);
    assert.throws(() => admin(assign('VAYU-REVOKED')), /active issued/);
    assert.throws(() => admin(assign('VAYU-OTHER', code, 'other')), /batch not found/);
    const search = `SELECT row_to_json(x) FROM public.search_print_certificate_recipients('2026','participant','Team A') x;`;
    assert.deepEqual(JSON.parse(admin(search)), { id:'VAYU-PARTICIPANT', recipient_name:'Ananya Fixture', award_title:'Participation', squad_name:'Team A' });
    const assigned = { code, credentialId:'VAYU-PARTICIPANT' };
    assert.deepEqual(JSON.parse(admin(assign(assigned.credentialId))), assigned);
    assert.deepEqual(JSON.parse(admin(assign(assigned.credentialId))), assigned);
    assert.equal(admin(search), '');
    assert.throws(() => admin(assign('VAYU-OTHER')), /already assigned/);
    assert.throws(() => admin(assign(assigned.credentialId,second)), /duplicate key/);
    run(`UPDATE public.verifiable_credentials SET metadata='{"revoked_at":"now"}' WHERE id='VAYU-PARTICIPANT';`);
    assert.throws(() => admin(assign(assigned.credentialId)), /active issued/);
    assert.equal(run('SELECT count(*) FROM public.verifiable_credentials;'), '4');
  } finally { execFileSync('dropdb', ['-h', '/tmp', database], { stdio: 'pipe' }); }
});
