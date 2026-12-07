import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const migrations = new URL('../../supabase/migrations/', import.meta.url);
const original = readFileSync(new URL('20261027000000_college_leaderboard.sql', migrations), 'utf8')
  .match(/CREATE TABLE IF NOT EXISTS public\.leaderboard_snapshots \([\s\S]*?\n\);/)?.[0];
const migration = readFileSync(new URL('20261207161800_college_leaderboard_snapshot_periods.sql', migrations), 'utf8');

test('snapshot history preserves same-day periods without changing the old writer', (t) => {
  const database = `vayuthon_snapshot_periods_${process.pid}`;
  try {
    execFileSync('createdb', ['-h', '/tmp', database], { stdio: 'pipe' });
  } catch {
    t.skip('Local PostgreSQL unavailable');
    return;
  }
  const run = sql => execFileSync('psql', ['-X', '-h', '/tmp', '-d', database, '-v', 'ON_ERROR_STOP=1', '-Atq'], {
    input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
  const writer = (date, period, rank) => `
    INSERT INTO public.leaderboard_snapshots (edition_slug, snapshot_date, snapshot_type, scope, ranked_rows, created_at)
    VALUES ('fixture', '${date}', '${period}', 'overall', '[{"rank":${rank}}]', clock_timestamp())
    ON CONFLICT (edition_slug, snapshot_date, scope) DO UPDATE SET
      snapshot_type = EXCLUDED.snapshot_type, ranked_rows = EXCLUDED.ranked_rows, created_at = EXCLUDED.created_at;
  `;
  try {
    assert.ok(original);
    run(original);
    run('ALTER TABLE public.leaderboard_snapshots ENABLE ROW LEVEL SECURITY; GRANT ALL ON public.leaderboard_snapshots TO service_role;');
    run(writer('2026-12-06', 'daily', 9));
    run(migration);
    run(`SET ROLE service_role; ${writer('2026-12-07','weekly',3)} ${writer('2026-12-07','daily',2)} ${writer('2026-12-07','manual',1)} ${writer('2026-12-07','weekly',4)} RESET ROLE;`);
    run(migration);
    assert.equal(run("SELECT count(*) FROM public.leaderboard_snapshots WHERE snapshot_date='2026-12-07';"), '1');
    const archive = JSON.parse(run("SELECT jsonb_object_agg(snapshot_type, ranked_rows->0->>'rank') FROM public.leaderboard_snapshot_periods WHERE snapshot_date='2026-12-07';"));
    assert.deepEqual(archive, { daily:'2', manual:'1', weekly:'4' });
    assert.equal(run("SELECT ranked_rows->0->>'rank' FROM public.leaderboard_snapshot_periods WHERE snapshot_date='2026-12-06';"), '9');
    assert.equal(run("SELECT has_table_privilege('anon','public.leaderboard_snapshot_periods','SELECT'), has_table_privilege('authenticated','public.leaderboard_snapshot_periods','SELECT');"), 'f|f');
    assert.equal(run("SELECT relrowsecurity FROM pg_class WHERE oid='public.leaderboard_snapshot_periods'::regclass;"), 't');
    run("SET ROLE service_role; DELETE FROM public.leaderboard_snapshots WHERE snapshot_date='2026-12-07'; RESET ROLE;");
    assert.equal(run("SELECT count(*) FROM public.leaderboard_snapshot_periods WHERE snapshot_date='2026-12-07';"), '0');
    assert.equal(run("SELECT count(*) FROM public.leaderboard_snapshot_periods WHERE snapshot_date='2026-12-06';"), '1');
  } finally {
    execFileSync('dropdb', ['-h', '/tmp', database], { stdio: 'pipe' });
  }
});
