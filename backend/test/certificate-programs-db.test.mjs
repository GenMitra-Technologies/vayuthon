import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('manual certificate programs keep immutable designs, skip duplicates, and retain legacy records', (t) => {
  const database = `vayuthon_cert_types_${process.pid}`;
  const run = (input) => execFileSync('psql', ['-X', '-h', '/tmp', '-d', database, '-v', 'ON_ERROR_STOP=1', '-qAt'], {
    input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
  try {
    execFileSync('createdb', ['-h', '/tmp', database], { stdio: 'pipe' });
  } catch {
    t.skip('Local PostgreSQL unavailable');
    return;
  }
  try {
    run(`
      CREATE TABLE public.event_config (edition_slug text PRIMARY KEY);
      INSERT INTO public.event_config VALUES ('2026'), ('other');
      CREATE TABLE public.verifiable_credentials (
        id text PRIMARY KEY, recipient_name text NOT NULL, recipient_email text NOT NULL,
        role text NOT NULL CHECK (role IN ('participant', 'finalist', 'winner', 'mentor', 'judge', 'organizer')),
        award_title text, edition_slug text NOT NULL REFERENCES public.event_config(edition_slug),
        issued_at timestamptz NOT NULL DEFAULT now(), verification_hash text NOT NULL, metadata jsonb
      );
      GRANT SELECT, INSERT, UPDATE ON public.verifiable_credentials TO service_role;
      INSERT INTO public.verifiable_credentials (id, recipient_name, recipient_email, role, edition_slug, verification_hash)
      VALUES ('VAYU-LEGACY', 'Fixture Builder', 'builder@example.test', 'participant', '2026', 'legacy-test');
    `);
    run(readFileSync(new URL('../../supabase/migrations/20261214000629_reusable_certificate_programs.sql', import.meta.url), 'utf8'));
    const program = run(`SET ROLE service_role;
      INSERT INTO public.certificate_programs (edition_slug,name,title,subtitle,description,theme,updated_by)
      VALUES ('2026', 'Internship', 'Internship Completion', 'Presented to', 'Completed the internship', 'professional', 'admin')
      RETURNING id;`);
    const issue = (email = 'builder@example.test', reference = 'Cohort A', edition = '2026', revision = 0) => `
      SELECT public.issue_program_certificate('${edition}', '${program}', ${revision}, 'Fixture Builder', '${email}', '${reference}', 'admin');`;
    const first = JSON.parse(run('SET ROLE service_role; ' + issue()));
    assert.equal(first.alreadyIssued, false);
    assert.deepEqual(JSON.parse(run('SET ROLE service_role; ' + issue('BUILDER@example.test', 'cohort a'))), { id: first.id, alreadyIssued: true });
    const laterBatch = JSON.parse(run('SET ROLE service_role; ' + issue('builder@example.test', 'Cohort B')));
    assert.notEqual(laterBatch.id, first.id);
    assert.throws(() => run('SET ROLE anon; SELECT * FROM public.certificate_programs;'), /permission denied/);
    assert.throws(() => run('SET ROLE authenticated; ' + issue()), /permission denied/);
    assert.throws(() => run('SET ROLE service_role; ' + issue('builder@example.test', 'Cohort C', 'other')), /type changed/);
    run(`UPDATE public.certificate_programs SET title = 'Revised Title', revision = 1, is_active = false WHERE id = '${program}';`);
    assert.throws(() => run('SET ROLE service_role; ' + issue('builder@example.test', 'Cohort C', '2026', 1)), /type changed/);
    assert.equal(run(`SELECT metadata->'program_design'->>'title' FROM public.verifiable_credentials WHERE id = '${first.id}';`), 'Internship Completion');
    assert.equal(run("SELECT count(*) FROM public.verifiable_credentials WHERE id = 'VAYU-LEGACY';"), '1');
    assert.equal(run("SELECT count(*) FROM public.verifiable_credentials WHERE role = 'custom';"), '2');
  } finally { execFileSync('dropdb', ['-h', '/tmp', database], { stdio: 'pipe' }); }
});
