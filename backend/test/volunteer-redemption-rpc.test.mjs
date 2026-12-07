import test from 'node:test';
import assert from 'node:assert/strict';
import { RedemptionsService } from '../src/services/database/redemptions.ts';

const pass = '09a37233-213a-469d-8190-e1f200000001';
const volunteer = '09a37233-213a-469d-8190-e1f200000002';
const fixture = (reply, calls) => new RedemptionsService({
  client: { rpc: async (...args) => { calls.push(args); return reply; } },
}, {});

test('the live scanner uses the same check-in pass in one verified claim', async () => {
  const calls = [];
  const data = { success: true, itemType: 'fixture-swag', redeemedAt: '2026-12-19T00:00:00Z', remainingCount: 0, squadName: 'Fixture Squad' };
  const result = await fixture({ data, error: null }, calls).redeemItem('fixture', pass, 'fixture-swag', volunteer, 'Fixture note');
  assert.deepEqual(result, data);
  assert.deepEqual(calls, [['redeem_volunteer_item', {
    p_edition: 'fixture', p_pass: pass, p_item: 'fixture-swag', p_volunteer: volunteer, p_notes: 'Fixture note',
  }]]);
});

test('an unavailable or unconfirmed write never appears as a redeemed item', async () => {
  for (const reply of [{data:null,error:{code:'PGRST202'}},{data:{success:true},error:null}]) {
    const calls = [];
    await assert.rejects(fixture(reply, calls).redeemItem('fixture', pass, 'fixture-swag'), /Unable to confirm this redemption/);
    assert.equal(calls.length, 1);
  }
});
