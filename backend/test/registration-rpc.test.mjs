import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseService } from '../src/services/supabase.ts';

test('spot registration omits fields absent from its database function signature', async () => {
  const db = new DatabaseService({ USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true' });
  db.isLive = true;
  db.client = {
    async rpc(name, args) {
      assert.equal(name, 'create_spot_team_with_participants');
      assert.equal(Object.keys(args).length, 12);
      assert.equal(args.p_fee, 499);
      assert.equal(args.p_provider, 'cash_on_site');
      assert.ok(!Object.hasOwn(args, 'p_registration_plan'));
      return { data: { status: 'pending_payment' }, error: null };
    },
    from() {
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) };
    },
  };
  const result = await db.createTeamAtomic({
    editionSlug: '2026', teamName: 'Spot Squad', problemStatement: 'Local test', solutionMedium: 'software',
    captainName: 'Test Captain', captainEmail: 'captain@example.test', captainPhone: '9876543210',
    captainConsent: true, participants: [], fee: 499, orderId: 'spot_test', provider: 'cash_on_site',
    isSpotRegistration: true,
  });
  assert.equal(result.status, 'pending_payment');
});
