import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index.ts';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';
import { PartnerOnboardInputSchema } from '../src/types/index.ts';
import { grantFixtureConsent } from './fixtures/dpdp.mjs';

test('Faculty roster isolates colleges, excludes minors and unconsented students, rejects legacy tokens', async () => {
  const env = { USE_MOCK_STORAGE: 'true', ENVIRONMENT: 'test' };
  const college = mockStorage.colleges[0];
  college.status = 'approved'; college.coordinator_email = 'faculty@example.com';
  mockStorage.profiles.push({ id: 'faculty-roster', email: 'faculty@example.com', role: 'participant' });
  mockStorage.participants = [
    { id: 'adult', name: 'Consenting adult', email: 'adult@example.com', college_id: college.id, edition_slug: '2026', age_category: 'adult' },
    { id: 'minor', name: 'Minor', email: 'minor@example.com', college_id: college.id, edition_slug: '2026', age_category: 'minor' },
    { id: 'peer', name: 'Other college', email: 'peer@example.com', college_id: 'other', edition_slug: '2026', age_category: 'adult' },
  ];
  grantFixtureConsent(mockStorage);
  mockStorage.participants.push({ id: 'pending', name: 'No consent', email: 'pending@example.com', college_id: college.id, edition_slug: '2026' });
  const headers = { Authorization: 'Bearer mock-jwt-faculty-roster' };
  const res = await app.request('/api/colleges/portal', { headers }, env);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data.roster.map(p => p.name), ['Consenting adult']);
  assert.equal(data.roster[0].email, undefined);
  assert.ok(data.circularKit.circular_draft.includes(college.name));
  assert.match(data.circularKit.whatsapp_message, /faculty@example.com/);
  assert.equal((await app.request('/api/colleges/portal', { headers: { 'X-College-Token': college.id } }, env)).status, 401);
  await assert.rejects(new DatabaseService(env).getCollegePrivateDashboard('unassigned@example.com'));
  college.status = 'pending';
  assert.equal((await app.request('/api/colleges/portal', { headers }, env)).status, 403);
});

test('Partner onboarding accepts absent logo and absent logo consent', () => {
  const result = PartnerOnboardInputSchema.parse({ collegeName: 'Example College', principalName: 'Principal', principalDesignation: 'Principal', coordinatorName: 'Faculty', coordinatorEmail: 'faculty@example.com', coordinatorPhone: '9876543210' });
  assert.equal(result.logoConsent, false);
});
