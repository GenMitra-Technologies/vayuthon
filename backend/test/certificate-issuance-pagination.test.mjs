import test from 'node:test';
import assert from 'node:assert/strict';
import { NOTICE_VERSION } from '../src/services/consent.ts';
import { CredentialsService } from '../src/services/database/credentials.ts';

const edition = 'fixture-edition';
function fixture({ failingPage = false } = {}) {
  const teamRows = Array.from({ length: 1001 }, (_, i) => ({
    id: `team-${String(i).padStart(4, '0')}`, team_name: 'Fixture squad',
  }));
  const rows = {
    teams: teamRows,
    participants: teamRows.map((_, i) => ({
      id: `${String(i).padStart(8, '0')}-fixture`, name: 'Fixture builder',
      email: `builder-${i}@example.test`, team_id: 'team-1000', age_category: 'adult',
      confirmation_status: (i === 1000 || (failingPage && i === 0)) ? 'confirmed' : 'pending',
    })),
    podium_locks: [{
      is_published: true,
      ranking_data: [{ teamId: 'team-1000', rank: 1 }],
      prize_mappings: [{ teamId: 'team-1000', rank: 1, prizeId: 'prize' }],
    }],
    prizes: [{ id: 'prize', rank_or_title: 'Fixture award' }],
    verifiable_credentials: [],
  };
  const writes = [];
  const client = { from(table) {
    const pool = rows[table];
    let ordered = false;
    let deleting = false;
    const query = {
      select: () => query,
      eq(key, value) { if (key === 'edition_slug') assert.equal(value, edition); return query; },
      in: () => query, neq: () => query,
      order(key) { ordered = key === 'id'; return query; },
      limit: () => query,
      maybeSingle: async () => ({ data: pool[0], error: null }),
      range: async (from, to) => {
        assert.equal(ordered, true);
        if (failingPage && table === 'participants' && from >= 900) {
          return { data: null, count: null, error: { message: 'Fixture later page unavailable' } };
        }
        // Model a server response limit smaller than the requested page.
        return { data: pool.slice(from, Math.min(to + 1, from + 180)), count: pool.length, error: null };
      },
      delete() { deleting = true; return query; },
      async upsert(value) { writes.push(['upsert', value]); return { error: null }; },
      then(resolve) {
        if (deleting) writes.push(['delete']);
        return Promise.resolve({ data: pool.slice(0, 1000), count: null, error: null }).then(resolve);
      },
    };
    return query;
  } };
  return { writes, service: new CredentialsService({ client, assertCanExecute() {} }, {
    getEventConfig: async () => ({ status: 'RESULTS_PUBLISHED' }),
    getCurrentConsent: async (email, slug) => {
      assert.ok(email === 'builder-1000@example.test' || (failingPage && email === 'builder-0@example.test'));
      assert.equal(slug, edition);
      return { event_processing: { granted: true, notice_version: NOTICE_VERSION, method: 'self' } };
    },
  }) };
}

test('certificate generation includes a confirmed winner past the database row cap', async () => {
  const { service, writes } = fixture();
  const result = await service.generateVerifiableCredentials(edition);
  assert.equal(result.issuedCount, 1);
  assert.equal(result.winnerCount, 1);
  assert.equal(writes.length, 2);
  assert.equal(writes[1][1].recipient_email, 'builder-1000@example.test');
  assert.match(writes[1][1].award_title, /Fixture award/);
});

test('an unreadable final participant page stops issuance before any writes', async () => {
  const { service, writes } = fixture({ failingPage: true });
  await assert.rejects(service.generateVerifiableCredentials(edition), /Fixture later page unavailable/);
  assert.deepEqual(writes, []);
});
