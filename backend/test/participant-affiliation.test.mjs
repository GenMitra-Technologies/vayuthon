import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index.ts';
import { ParticipantInputSchema, RegisterTeamInputSchema } from '../src/types/index.ts';
import { mockStorage, DatabaseService } from '../src/services/supabase.ts';
import { requiredConsents, consentTestSalt, grantFixtureConsent } from './fixtures/dpdp.mjs';
const identity = { name: 'Professional Builder', email: 'professional@example.com', phone: '9876543210', isCaptain: true };

test('status validation accepts professionals and independent builders without academic details', () => {
  const professional = ParticipantInputSchema.parse({ ...identity, participantStatus: 'professional', organization: 'Example Company', jobRole: 'Engineer', college: 'Stale institution', collegeId: 'stale-id', graduationYear: 2026 });
  assert.equal(professional.college, ''); assert.equal(professional.collegeId, undefined); assert.equal(professional.graduationYear, null);
  assert.equal(ParticipantInputSchema.safeParse({ ...identity, participantStatus: 'professional' }).success, false);
  assert.equal(ParticipantInputSchema.parse({ ...identity, participantStatus: 'independent' }).graduationYear, null);
  assert.equal(ParticipantInputSchema.safeParse({ ...identity, participantStatus: 'student' }).success, false);
  assert.equal(ParticipantInputSchema.parse({ ...identity, participantStatus: 'alumni', college: 'Former College', graduationYear: 2003 }).graduationYear, 2003);
});

test('team registration accepts an omitted hackathon theme and defaults it to Open Innovation', () => {
  const parsed = RegisterTeamInputSchema.parse({
    teamName: 'Open Builders',
    plan: 'team_pass',
    problemStatementTitle: 'An accessible public transport application',
    solutionMedium: 'software',
    consents: { event_processing: true, age_18_declaration: true },
    captainConsent: true,
    participants: [{ ...identity, participantStatus: 'independent' }],
  });
  assert.equal(parsed.theme, 'Open Innovation');
});

test('professional registration persists affiliation and returns it in the protected roster; edits preserve authorization', async () => {
  const env = { USE_MOCK_STORAGE: 'true', ENVIRONMENT: 'test', EDITION_SLUG: '2026', ALLOW_SIMULATED_PAYMENTS: 'true', CONSENT_HASH_SALT: consentTestSalt };
  Object.assign(mockStorage.config, { status: 'REGISTRATION_OPEN', public_checkout_enabled: true, registration_fee: 499, enabled_payment_gateways: ['razorpay', 'cashfree'] });
  mockStorage.profiles.push({ id: 'professional-user', email: identity.email, role: 'captain' });
  const response = await app.request('/api/registrations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ teamName: 'Professional Builders', plan: 'team_pass', problemStatementTitle: 'An accessible public transport application', solutionMedium: 'software', consents: requiredConsents, captainConsent: true, preferredProvider: 'razorpay', participants: [{ ...identity, participantStatus: 'professional', organization: 'Example Company', jobRole: 'Engineer' }] }) }, env);
  assert.ok([200,201].includes(response.status), await response.clone().text());
  const member = mockStorage.participants.find(p => p.email === identity.email);
  assert.equal(member.participant_status, 'professional'); assert.equal(member.graduation_year, null); assert.equal(member.organization, 'Example Company');
  const headers = { Authorization: 'Bearer mock-jwt-professional-user', 'Content-Type': 'application/json' };
  const roster = await app.request('/api/squad/team', { headers }, env);
  assert.equal(roster.status, 200);
  const data = await roster.json();
  assert.equal(data.team.participants[0].participantStatus, 'professional'); assert.equal(data.team.participants[0].jobRole, 'Engineer');
  const edit = await app.request(`/api/squad/participants/${member.id}`, { method: 'PATCH', headers, body: JSON.stringify({ jobRole: 'Senior Engineer' }) }, env);
  assert.equal(edit.status, 200, await edit.clone().text());
  assert.equal(mockStorage.participants.find(p => p.id === member.id).job_role, 'Senior Engineer');
  const invalid = await app.request(`/api/squad/participants/${member.id}`, { method: 'PATCH', headers, body: JSON.stringify({ participantStatus: 'student' }) }, env);
  assert.equal(invalid.status, 400);
  grantFixtureConsent(mockStorage);
  // Even an incorrectly linked professional is excluded from college sharing.
  member.college_id = mockStorage.colleges[0].id;
  assert.equal((await new DatabaseService(env).collegeEligibleParticipants([member])).length, 0);
});

test('100% coupon confirms a free squad and records the redeemed coupon', async () => {
  const env = { USE_MOCK_STORAGE: 'true', ENVIRONMENT: 'test', EDITION_SLUG: '2026', ALLOW_SIMULATED_PAYMENTS: 'true', CONSENT_HASH_SALT: consentTestSalt };
  const previousConfig = { ...mockStorage.config };
  const coupon = {
    id: crypto.randomUUID(), edition_slug: '2026', code: `FREE${Date.now()}`,
    discount_type: 'percent', discount_value: 100, eligibility: 'anyone',
    eligible_email: null, eligible_team_id: null, max_redemptions: 1,
    is_active: true, starts_at: null, expires_at: null,
  };
  mockStorage.discountCoupons.push(coupon);
  Object.assign(mockStorage.config, {
    status: 'REGISTRATION_OPEN', public_checkout_enabled: true,
    registration_fee: 499, fee_unit: 'per_team', enabled_payment_gateways: ['razorpay'],
  });

  try {
    const response = await app.request('/api/registrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        teamName: 'Fully Sponsored Squad',
        plan: 'team_pass',
        problemStatementTitle: 'A useful public transport application',
        solutionMedium: 'software',
        consents: requiredConsents,
        captainConsent: true,
        preferredProvider: 'razorpay',
        couponCode: coupon.code,
        participants: [{
          name: 'Sponsored Captain', email: `sponsored-${Date.now()}@example.test`,
          phone: '9876543210', participantStatus: 'independent', isCaptain: true,
        }],
      }),
    }, env);

    assert.equal(response.status, 201, await response.clone().text());
    const result = await response.json();
    assert.equal(result.status, 'confirmed');
    assert.equal(result.payment.required, false);
    assert.equal(result.payment.fee, 0);
    assert.equal(result.payment.originalFee, 499);
    assert.equal(result.payment.discount, 499);
    assert.equal(result.payment.provider, 'free_exemption');
    const team = mockStorage.teams.find((item) => item.id === result.teamId);
    assert.equal(team.status, 'confirmed');
    assert.equal(team.registration_plan, 'team_pass');
    assert.equal(team.original_price, 499);
    assert.equal(team.coupon_discount, 499);
    assert.equal(team.amount_paid, 0);
    const payment = mockStorage.payments.find((item) => item.team_id === result.teamId);
    assert.equal(payment.amount, 0);
    assert.equal(payment.registration_plan, 'team_pass');
    assert.equal(payment.original_amount, 499);
    assert.equal(payment.discount_amount, 499);
    assert.equal(payment.status, 'success');
    const redemption = mockStorage.couponRedemptions.find((item) => item.team_id === result.teamId);
    assert.equal(redemption.status, 'redeemed');
    assert.equal(redemption.original_amount, 499);
    assert.equal(redemption.discount_amount, 499);
    assert.equal(redemption.final_amount, 0);
  } finally {
    mockStorage.config = previousConfig;
    mockStorage.discountCoupons = mockStorage.discountCoupons.filter((item) => item.id !== coupon.id);
  }
});
