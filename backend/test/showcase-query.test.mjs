import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseService } from '../src/services/supabase.ts';

function fixture({ draft = false, error = null, relation = 'array' } = {}) {
  const db = new DatabaseService({ ENVIRONMENT: 'test', USE_MOCK_STORAGE: 'true' });
  const calls = [];
  const submission = { title: 'Submission title', summary: 'Submitted summary', github_url: 'https://example.com/repo', live_demo_url: 'https://example.com/demo', demo_video_url: null, status: draft ? 'draft' : 'submitted' };
  db.client = { from(table) {
    let after;
    const query = {
      select(columns) { calls.push({ table, columns }); return query; },
      in(column, values) { calls.push({ table, column, values }); return query; },
      eq(column, value) { calls.push({ table, column, value }); return query; },
      order() { return query; },
      gt(column, value) { assert.equal(column, 'id'); after = value; return query; },
      async limit() {
        if (after) return { data: [], error: null };
        if (table === 'community_votes') return { data: [{ id: 'vote-1', squad_id: 'one' }, { id: 'vote-2', squad_id: 'one' }], error: null };
        return { data: [{ id: 'one', team_name: 'Real Squad', solution_medium: 'hardware', problem_statement_title: 'Team idea', repo_url: null, demo_video_url: null, table_number: 'B12', submissions: relation === 'object' ? submission : relation === 'null' ? null : [submission] }], error };
      },
    };
    return query;
  } };
  return { db, calls };
}
test('showcase uses real schema fields, edition/status filters and public response shape', async () => {
  const { db, calls } = fixture();
  const rows = await db.getShowcaseSquads('2026');
  assert.deepEqual(rows, [{ id: 'one', name: 'Real Squad', track: 'hardware', project_title: 'Submission title', project_description: 'Submitted summary', repo_url: 'https://example.com/repo', demo_url: 'https://example.com/demo', video_url: null, table_number: 'B12', votes: 2 }]);
  const columns = calls.find(call => call.table === 'teams' && call.columns).columns;
  assert.match(columns, /team_name/);
  assert.match(columns, /submissions\(title, summary/);
  assert.doesNotMatch(columns, /(?:^|,\s*)(?:name|track|project_title|project_description|demo_url|video_url)(?:,|$)/);
  assert.ok(calls.some(call => call.column === 'status' && call.values.join(',') === 'confirmed,checked_in'));
  for (const table of ['teams', 'community_votes']) {
    assert.equal(calls.filter(call => call.table === table && call.column === 'edition_slug' && call.value === '2026').length, 2);
  }
});
test('draft submissions are not exposed in public showcase', async () => {
  const { db } = fixture({ draft: true });
  const [row] = await db.getShowcaseSquads('2026');
  assert.equal(row.project_title, 'Team idea');
  assert.equal(row.project_description, '');
  assert.equal(row.repo_url, null);
  assert.equal(row.demo_url, null);
});
test('query failures remain failures instead of empty successful galleries', async () => {
  const { db } = fixture({ error: { message: 'database failure' } });
  await assert.rejects(db.getShowcaseSquads('2026'), /Unable to load showcase projects/);
});

test('supports one-to-one submission objects and teams without submissions', async () => {
  const object = fixture({ relation: 'object' });
  assert.equal((await object.db.getShowcaseSquads('2026'))[0].project_title, 'Submission title');
  const empty = fixture({ relation: 'null' });
  assert.equal((await empty.db.getShowcaseSquads('2026'))[0].project_title, 'Team idea');
});
