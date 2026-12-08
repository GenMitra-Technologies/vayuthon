import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index.ts';
import { buildCollegeCircularKit } from '../src/services/college-circular.ts';
const env = { USE_MOCK_STORAGE: 'true', ENVIRONMENT: 'test' };
const application = { collegeName: 'Circular Draft Test College', principalName: 'Dr Principal', principalDesignation: 'Principal', coordinatorName: 'Faculty Coordinator', coordinatorEmail: 'faculty@college.edu', coordinatorPhone: '9876543210' };

test('onboarding returns personalized circular text for display and copying', async () => {
  const response = await app.request('/api/colleges/partner-onboard', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(application) }, env);
  assert.equal(response.status, 201);
  const data = await response.json();
  assert.match(data.circularKit.circular_draft, /Circular Draft Test College/);
  assert.match(data.circularKit.circular_draft, /faculty@college.edu/);
  assert.match(data.circularKit.circular_draft, /subject to institutional approval/);
  assert.match(data.circularKit.whatsapp_message, /19–20 December 2026/);
  assert.ok(data.circularKit.whatsapp_message.split("\n").includes("*Registration and event details:* https://vayuthon.genmitra.com/"));
});
test('coordinator email is required, including when logo is omitted', async () => {
  const { coordinatorEmail, ...withoutEmail } = application;
  for (const email of [undefined, '', 'invalid-email']) {
    const response = await app.request('/api/colleges/partner-onboard', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...withoutEmail, coordinatorEmail: email }) }, env);
    assert.equal(response.status, 400);
  }
});
test('drafts provide editable placeholders when institutional contacts are not set', () => {
  const kit = buildCollegeCircularKit({ name: 'Example College' });
  assert.match(kit.circular_draft, /\[Institution SPOC contact\]/);
  assert.doesNotMatch(kit.circular_draft, /undefined|null/);
});
