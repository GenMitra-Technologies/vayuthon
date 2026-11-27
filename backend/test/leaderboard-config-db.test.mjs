import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

test('leaderboard_config: upsert on conflict (edition_slug) updates existing configuration without duplicate key violation', (t) => {
  const database = `vayuthon_lb_config_${process.pid}`;
  try {
    execFileSync('createdb', ['-h', '/tmp', database], { stdio: 'pipe' });
  } catch {
    t.skip('Local PostgreSQL unavailable');
    return;
  }

  const run = (sql) =>
    execFileSync('psql', ['-h', '/tmp', '-d', database, '-v', 'ON_ERROR_STOP=1', '-Atq'], {
      input: sql,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    }).trim();

  try {
    run(`
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now());
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$;
      CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT 'service_role'::text$$;
    `);

    for (const file of readdirSync(new URL('../../supabase/migrations/', import.meta.url)).sort()) {
      run(readFileSync(new URL(`../../supabase/migrations/${file}`, import.meta.url), 'utf8'));
    }

    // Verify initial seed exists for 2026
    const initial = JSON.parse(
      run(`SELECT json_build_object('slug', edition_slug, 'mode', public_display_mode, 'target', target_registrations) FROM leaderboard_config WHERE edition_slug = '2026';`)
    );
    assert.equal(initial.slug, '2026');

    // Simulate an upsert on conflict edition_slug (matching Supabase .upsert(..., { onConflict: 'edition_slug' }))
    run(`
      INSERT INTO leaderboard_config (
        edition_slug,
        size_threshold,
        points_per_verified_participant,
        points_per_idea_submission,
        points_per_attendance_confirmation,
        min_verified_to_appear,
        target_registrations,
        frozen,
        public_display_mode,
        public_display_label,
        show_rank_numbers_in_top10,
        updated_at
      ) VALUES (
        '2026',
        2500,
        2.00,
        10.00,
        5.00,
        2,
        750,
        true,
        'full_ranking',
        'Top Campuses',
        true,
        NOW()
      )
      ON CONFLICT (edition_slug) DO UPDATE SET
        size_threshold = EXCLUDED.size_threshold,
        points_per_verified_participant = EXCLUDED.points_per_verified_participant,
        points_per_idea_submission = EXCLUDED.points_per_idea_submission,
        points_per_attendance_confirmation = EXCLUDED.points_per_attendance_confirmation,
        min_verified_to_appear = EXCLUDED.min_verified_to_appear,
        target_registrations = EXCLUDED.target_registrations,
        frozen = EXCLUDED.frozen,
        public_display_mode = EXCLUDED.public_display_mode,
        public_display_label = EXCLUDED.public_display_label,
        show_rank_numbers_in_top10 = EXCLUDED.show_rank_numbers_in_top10,
        updated_at = EXCLUDED.updated_at;
    `);

    const updated = JSON.parse(
      run(`SELECT json_build_object('slug', edition_slug, 'mode', public_display_mode, 'target', target_registrations, 'frozen', frozen) FROM leaderboard_config WHERE edition_slug = '2026';`)
    );
    assert.equal(updated.slug, '2026');
    assert.equal(updated.mode, 'full_ranking');
    assert.equal(updated.target, 750);
    assert.equal(updated.frozen, true);

    // Verify snapshots upsert on conflict (edition_slug, snapshot_date, scope)
    run(`
      INSERT INTO leaderboard_snapshots (
        edition_slug,
        snapshot_date,
        snapshot_type,
        scope,
        ranked_rows
      ) VALUES (
        '2026',
        CURRENT_DATE,
        'daily',
        'overall',
        '[]'::jsonb
      )
      ON CONFLICT (edition_slug, snapshot_date, scope) DO UPDATE SET
        ranked_rows = EXCLUDED.ranked_rows;
    `);

    // Run again with updated payload - must not throw unique constraint violation
    run(`
      INSERT INTO leaderboard_snapshots (
        edition_slug,
        snapshot_date,
        snapshot_type,
        scope,
        ranked_rows
      ) VALUES (
        '2026',
        CURRENT_DATE,
        'daily',
        'overall',
        '[{"rank": 1}]'::jsonb
      )
      ON CONFLICT (edition_slug, snapshot_date, scope) DO UPDATE SET
        ranked_rows = EXCLUDED.ranked_rows;
    `);

    const snapshot = JSON.parse(
      run(`SELECT json_build_object('scope', scope, 'rows', ranked_rows) FROM leaderboard_snapshots WHERE edition_slug = '2026' AND snapshot_date = CURRENT_DATE AND scope = 'overall';`)
    );
    assert.equal(snapshot.scope, 'overall');
    assert.deepEqual(snapshot.rows, [{ rank: 1 }]);
  } finally {
    execFileSync('dropdb', ['-h', '/tmp', database], { stdio: 'pipe' });
  }
});

