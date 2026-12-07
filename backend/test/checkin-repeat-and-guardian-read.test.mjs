import test from 'node:test';
import assert from 'node:assert/strict';
import { CheckInService } from '../src/services/database/check-in.ts';

const firstStamp = '2026-12-19T00:00:00.000Z';
const builder = { id: 'fixture-builder', age_category: 'adult', checked_in_at: null, teams: { team_name: 'Fixture Squad', status: 'confirmed' } };
function fixture({ row = builder, guardianError = null, concurrent = false } = {}) {
  let writes = 0;
  let participantReads = 0;
  const client = { from(table) {
    let update = false;
    let requiresEmptyStamp = false;
    const query = {
      select: () => query, eq: () => query, order: () => query, limit: () => query,
      update: () => { writes++; update = true; return query; },
      is: (key, value) => { assert.deepEqual([key,value], ['checked_in_at', null]); requiresEmptyStamp = true; return query; },
      maybeSingle: async () => {
        if (table === 'minor_guardian_calls') return { data: null, error: guardianError };
        if (update) return { data: concurrent && requiresEmptyStamp ? null : { ...row, checked_in_at: 'new' }, error: null };
        participantReads++;
        return { data: concurrent && participantReads > 1 ? { ...row, checked_in_at: firstStamp } : row, error: null };
      },
    };
    return query;
  } };
  return {
    service: new CheckInService({ assertCanExecute(){}, client, isLive: true }, {}),
    writes: () => writes,
  };
}
test('a repeat check-in preserves the first recorded arrival and does not write again', async () => {
  const { service, writes } = fixture({ row: { ...builder, checked_in_at: firstStamp } });
  const result = await service.checkInWithToken('fixture-pass');
  assert.equal(result.eligible, true);
  assert.equal(result.participant.checked_in_at, firstStamp);
  assert.equal(writes(), 0);
});

test('a scan that arrives concurrently returns the verified first timestamp', async () => {
  const { service, writes } = fixture({ concurrent: true });
  const result = await service.checkInWithToken('fixture-pass');
  assert.equal(result.eligible, true);
  assert.equal(result.participant.checked_in_at, firstStamp);
  assert.equal(writes(), 1);
});

test('a guardian lookup outage does not admit or claim approval is missing', async () => {
  const { service, writes } = fixture({ row: { ...builder, age_category: 'minor' }, guardianError: {} });
  await assert.rejects(service.checkInWithToken('fixture-pass'), /Unable to verify guardian approval/);
  assert.equal(writes(), 0);
});

test('a verified absence of guardian approval still prevents check-in', async () => {
  const { service, writes } = fixture({ row: { ...builder, age_category: 'minor' } });
  const result = await service.checkInWithToken('fixture-pass');
  assert.equal(result.eligible, false);
  assert.equal(writes(), 0);
});
