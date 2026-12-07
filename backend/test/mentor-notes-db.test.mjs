import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('private mentor note schema requires a matching mentor assignment and cascades removal', t => {
  const database = `vayuthon_mentor_notes_${process.pid}`;
  const run = sql => execFileSync('psql', ['-h', '/tmp', '-d', database, '-v', 'ON_ERROR_STOP=1', '-Atq'], {
    input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
  try {
    execFileSync('createdb', ['-h', '/tmp', database], { stdio: 'pipe' });
  } catch {
    t.skip('Local PostgreSQL unavailable');
    return;
  }
  try {
    run(`CREATE TABLE public.team_staff_assignments (
      team_id uuid NOT NULL, staff_id uuid NOT NULL, assignment_type text NOT NULL,
      UNIQUE(team_id, staff_id, assignment_type)
    );`);
    run(readFileSync(new URL('../../supabase/migrations/20261207043000_mentor_advisory_notes.sql', import.meta.url), 'utf8'));
    const [team, mentor, juror] = Array.from({ length: 3 }, () => crypto.randomUUID());
    run(`INSERT INTO team_staff_assignments VALUES ('${team}','${mentor}','mentor'),('${team}','${juror}','jury');`);
    const save = staff => run(`SET ROLE service_role; INSERT INTO mentor_advisory_notes (team_id,staff_id,note) VALUES ('${team}','${staff}','fixture')
      ON CONFLICT (staff_id,team_id) DO UPDATE SET note = EXCLUDED.note RETURNING note;`);
    assert.equal(save(mentor), 'fixture');
    assert.equal(save(mentor), 'fixture');
    assert.throws(() => save(juror));
    for (const role of ['anon', 'authenticated']) {
      assert.equal(run(`SELECT has_table_privilege('${role}', 'mentor_advisory_notes', 'SELECT')`), 'f');
      assert.equal(run(`SELECT has_table_privilege('${role}', 'mentor_advisory_notes', 'INSERT')`), 'f');
    }
    assert.equal(run(`SELECT relrowsecurity FROM pg_class WHERE oid = 'public.mentor_advisory_notes'::regclass`), 't');
    run(`DELETE FROM team_staff_assignments WHERE staff_id='${mentor}';`);
    assert.equal(run('SELECT count(*) FROM mentor_advisory_notes;'), '0');
  } finally {
    execFileSync('dropdb', ['-h', '/tmp', '--if-exists', database], { stdio: 'pipe' });
  }
});
