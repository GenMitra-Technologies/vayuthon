import test from 'node:test';
import assert from 'node:assert/strict';
import { CollegeLeaderboardService } from '../src/services/database/college-leaderboard.ts';
import { ParticipantConsentService } from '../src/services/database/consent.ts';
import { NOTICE_VERSION } from '../src/services/consent.ts';

const edition = '2026';
const uuid = n => 'b0000000-0000-0000-0000-' + String(n).padStart(12, '0');
function fixture(failTable) {
  const participants = Array.from({ length: 1003 }, (_, i) => ({
    id: uuid(i), email: 'builder-' + i + '@example.test', confirmation_status: 'confirmed',
    verification_status: 'verified', participant_status: 'student', edition_slug: edition,
    age_category: i === 1002 ? 'minor' : 'adult',
  }));
  const current_consent = participants.flatMap((p, i) => ['event_processing', 'college_sharing'].map((purpose, j) => ({
    id: uuid(i * 2 + j), subject_email: p.email, edition_slug: edition, purpose,
    granted: !(purpose === 'college_sharing' && i === 1001),
    notice_version: NOTICE_VERSION, method: 'self_web', created_at: '2026-12-06T00:00:00Z',
  })));
  const all = { participants, current_consent, colleges: [] };
  const client = { from(table) {
    let size = 1000, after, offset = 0, included = [];
    const reply = () => {
      if (table === failTable && (after !== undefined || offset > 0)) return { data: null, error: {} };
      return { data: all[table].filter(row => (!after || row.id > after) &&
        included.every(([key, values]) => values.includes(row[key])))
        .slice(offset, offset + size), error: null };
    };
    const query = {
      select: () => query, order: () => query,
      eq: (key, value) => { assert.deepEqual([key, value], table === 'colleges' ? ['status', 'approved'] : ['edition_slug', edition]); return query; },
      gt: (key, value) => { assert.equal(key, 'id'); after = value; return query; },
      in: (key, values) => { included.push([key, values]); return query; },
      range: (start, end) => { offset = start; size = Math.min(1000, end - start + 1); return query; },
      limit: max => { size = Math.min(1000, max); return query; },
      then: resolve => Promise.resolve(reply()).then(resolve),
    };
    return query;
  } };
  const conn = { assertCanExecute() {}, isLive: true, client };
  const consent = new ParticipantConsentService(conn, {});
  const service = new CollegeLeaderboardService(conn, {
    getLeaderboardConfig: async () => ({ editionSlug: edition }),
    getPartnerWallColleges: async () => [],
    getLatestSnapshotRows: async () => [],
    collegeEligibleParticipants: rows => consent.collegeEligibleParticipants(rows, edition),
  });
  return { service, consent, participants };
}

test('campus progress uses all verified consenting participants, never denied or minor rows', async () => {
  const { service, consent, participants } = fixture();
  const result = await service.getLeaderboardRankings({});
  assert.equal(result.verifiedBuildersCount, 1001);
  const nearEnd = await consent.collegeEligibleParticipants(participants.slice(-3), edition);
  assert.deepEqual(nearEnd.map(row => row.id), [uuid(1000)]);
});

test('a later unreadable participant or consent page stops rather than truncates campus progress', async () => {
  await assert.rejects(fixture('participants').service.getLeaderboardRankings({}), /participants/i);
  await assert.rejects(fixture('current_consent').service.getLeaderboardRankings({}), /consent/i);
});
