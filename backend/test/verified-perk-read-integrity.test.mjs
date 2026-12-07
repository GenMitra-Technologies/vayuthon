import test from 'node:test';
import assert from 'node:assert/strict';
import { RedemptionsService } from '../src/services/database/redemptions.ts';

function fixture(reply) {
  const client = { from() {
    const query = {
      select: () => query, eq: () => query,
      maybeSingle: async () => reply,
      then: resolve => Promise.resolve(reply).then(resolve),
    };
    return query;
  } };
  return new RedemptionsService({client}, {});
}

test('an empty verified live perk catalog does not invent volunteer stations', async () => {
  assert.deepEqual(await fixture({ data: { redemption_items: [] }, error: null }).getRedemptionItems('fixture', { strict: true }), []);
  await assert.rejects(fixture({ data: null, error: null }).getRedemptionItems('fixture', { strict: true }), /Unable to load perk settings/);
  await assert.rejects(fixture({ data: { redemption_items: {} }, error: null }).getRedemptionItems('fixture', { strict: true }), /Unable to load perk settings/);
});

test('missing perk history is not reported as a verified unclaimed list', async () => {
  assert.deepEqual(await fixture({ data: [], error: null }).getParticipantRedemptions('fixture'), []);
  await assert.rejects(fixture({ data: null, error: null }).getParticipantRedemptions('fixture'), /Unable to load participant perk history/);
});
