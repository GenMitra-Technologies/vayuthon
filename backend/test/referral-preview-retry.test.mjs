import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseService } from '../src/services/supabase.ts';
import { referralsRouter } from '../src/routes/referrals.ts';

const env = { ENVIRONMENT: 'test', USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true' };

test('referral preview distinguishes an unavailable lookup from a real miss', async t => {
  let unavailable = true;
  const lookup = t.mock.method(DatabaseService.prototype, 'resolveReferralCode', async (_code, _email, _phone, _edition, options) => {
    assert.equal(options?.requireAvailableLookup, true);
    if (unavailable) throw new Error('Synthetic data service outage');
    return null;
  });
  const failure = await referralsRouter.request('/validate/SQ-ABC123', {}, env);
  assert.equal(failure.status, 503);
  assert.deepEqual(await failure.json(), { success: false, error: 'Referral code lookup is temporarily unavailable.' });
  unavailable = false;
  const miss = await referralsRouter.request('/validate/SQ-ABC123', {}, env);
  assert.equal(miss.status, 200);
  assert.deepEqual(await miss.json(), { success: true, valid: false });
  assert.equal(lookup.mock.callCount(), 2);
});
