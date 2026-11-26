import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

test('Special prize migration preserves existing seed rows and can be reapplied', (t) => {
  const database = `vayuthon_special_prizes_${process.pid}`;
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
      CREATE SCHEMA auth;
      CREATE TABLE auth.users (
        id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}',
        raw_app_meta_data jsonb DEFAULT '{}', created_at timestamptz DEFAULT now()
      );
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
      CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT 'service_role'::text $$;
    `);
    const directory = new URL('../../supabase/migrations/', import.meta.url);
    const filename = '20261127000000_special_sponsor_prizes.sql';
    for (const file of readdirSync(directory).filter((file) => file < filename && file.endsWith('.sql')).sort()) {
      run(readFileSync(new URL(file, directory), 'utf8'));
    }

    const title = "edition_slug = '2026' AND rank_or_title = 'Best Project Built with ElevenLabs'";
    const legacyRows = `SELECT coalesce(jsonb_agg(to_jsonb(p) - ARRAY[
      'description', 'winner_type', 'reward_description', 'eligibility_criteria', 'sponsor_id'
    ] ORDER BY id), '[]') FROM prizes p WHERE NOT (${title});`;
    const original = run(legacyRows);
    assert.match(original, /1st Place Champion/);
    const migration = readFileSync(new URL(filename, directory), 'utf8');

    run(migration);
    assert.equal(run(legacyRows), original);
    assert.equal(run(`SELECT category, sponsor_partner, is_active, winner_type, sponsor_id FROM prizes WHERE ${title};`),
      'special_award|ElevenLabs|f|team|');
    assert.equal(run(`SET ROLE anon; SELECT count(*) FROM prizes WHERE ${title};`), '0');
    assert.match(run(`SELECT reward_description, eligibility_criteria FROM prizes WHERE ${title};`),
      /3 months of ElevenLabs Scale tier.*final submission\. Judged separately from the overall winner\./);

    const row = run(`SELECT to_jsonb(p) FROM prizes p WHERE ${title};`);
    run(migration);
    assert.equal(run(`SELECT to_jsonb(p) FROM prizes p WHERE ${title};`), row);
    assert.equal(run(legacyRows), original);

    run(`DELETE FROM prizes WHERE ${title};
      INSERT INTO sponsors (edition_slug, name) VALUES ('2026', 'ElevenLabs');`);
    run(migration);
    assert.equal(run(`SELECT (p.sponsor_id = s.id) FROM prizes p JOIN sponsors s ON p.sponsor_id = s.id
      WHERE p.rank_or_title = 'Best Project Built with ElevenLabs' AND s.name = 'ElevenLabs';`), 't');
    run(`DELETE FROM sponsors WHERE edition_slug = '2026' AND name = 'ElevenLabs';`);
    assert.equal(run(`SELECT sponsor_id, sponsor_partner FROM prizes WHERE ${title};`), '|ElevenLabs');

    run(`UPDATE prizes SET is_active = true, reward_description = 'Admin edited reward' WHERE ${title};`);
    run(migration);
    assert.equal(run(`SET ROLE anon; SELECT reward_description FROM prizes WHERE ${title};`), 'Admin edited reward');

    const perksMigration = readFileSync(new URL('20261127000001_elevenlabs_participant_and_winner_perks.sql', directory), 'utf8');
    const allPrizes = 'SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM prizes p;';
    const beforePerks = run(allPrizes);
    run(perksMigration);

    const perks = "edition_slug = '2026' AND rank_or_title IN ('ElevenLabs Perk: Every Participant', 'ElevenLabs Perk: Overall Winning Team')";
    assert.equal(run(`SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM prizes p WHERE NOT (${perks});`), beforePerks);
    assert.equal(run(`SELECT count(*) FROM prizes WHERE (${perks})
      AND category = 'special_award' AND sponsor_partner = 'ElevenLabs' AND NOT is_active;`), '2');
    assert.equal(run(`SELECT rank_or_title FROM prizes WHERE (${perks}) OR (${title}) ORDER BY display_order;`),
      ['ElevenLabs Perk: Every Participant', 'ElevenLabs Perk: Overall Winning Team', 'Best Project Built with ElevenLabs'].join('\n'));
    assert.equal(run(`SET ROLE anon; SELECT count(*) FROM prizes WHERE ${perks};`), '0');

    run(`UPDATE prizes SET reward_description = 'Previously edited perk'
      WHERE edition_slug = '2026' AND rank_or_title = 'ElevenLabs Perk: Every Participant';`);
    const beforeReapply = run(allPrizes);
    run(perksMigration);
    assert.equal(run(allPrizes), beforeReapply);
  } finally {
    execFileSync('dropdb', ['-h', '/tmp', database], { stdio: 'pipe' });
  }
});
