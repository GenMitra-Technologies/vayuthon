import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { squadRouter } from '../src/routes/squad.ts';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';
import { RedemptionsService } from '../src/services/database/redemptions.ts';
import { consentTestSalt, requiredConsents } from './fixtures/dpdp.mjs';

const env = { USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true', ENVIRONMENT: 'test',
  CONSENT_HASH_SALT: consentTestSalt, EDITION_SLUG: '2026' };

test('the event pass owner sees claims on their linked participant record', async () => {
  const app = new Hono();
  app.route('/api/squad', squadRouter);
  const db = new DatabaseService(env);
  const email = 'perk-owner@example.test';
  const account = await db.signUpUser({ email, password: 'fixture-password-123', fullName: 'Fixture Builder',
    consents: requiredConsents, role: 'participant' });
  const participant = { id: 'fixture-linked-participant', user_id: account.user.id, email,
    name: 'Fixture Builder', team_id: 'fixture-squad', checkin_token: 'fixture-pass-token' };
  assert.notEqual(participant.id, account.user.id);
  mockStorage.participants.push(participant);
  mockStorage.teams.push({ id: 'fixture-squad', team_name: 'Fixture Squad', status: 'confirmed' });
  const claim = { participant_id: participant.id, item_type: 'swag_kit' };
  mockStorage.participantRedemptions.push(claim);

  const response = await app.request('/api/squad/redemptions', {
    headers: { Authorization: `Bearer ${account.session.access_token}` },
  }, env);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).redemptions, [claim]);
});

test('a failed database history read is not treated as zero claims', async () => {
  const client = { from: () => ({ select: () => ({ eq: async () => ({ data: null, error: { message: 'Fixture outage' } }) }) }) };
  const service = new RedemptionsService({ client }, {});
  await assert.rejects(service.getParticipantRedemptions('fixture'), /Unable to load participant perk history/);
});
