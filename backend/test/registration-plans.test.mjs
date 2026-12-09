import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index.ts';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';
import { ReminderService } from '../src/services/reminder-service.ts';
import { requiredConsents, consentTestSalt } from './fixtures/dpdp.mjs';

const env = { USE_MOCK_STORAGE: 'true', ENVIRONMENT: 'test', EDITION_SLUG: '2026', CONSENT_HASH_SALT: consentTestSalt, PUBLIC_SITE_URL: 'https://vayuthon.genmitra.com' };
const db = new DatabaseService(env);

function participants(size, suffix) {
  return Array.from({ length: size }, (_, i) => ({
    name: `Builder ${suffix} ${i + 1}`, email: `plan-${suffix}-${i + 1}@example.test`, phone: `98765432${String(i).padStart(2, '0')}`,
    participantStatus: 'independent', isCaptain: i === 0,
  }));
}

async function register({ plan, size, couponCode, suffix }) {
  return app.request('/api/registrations', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ editionSlug: '2026', teamName: `Plan ${suffix}`, plan, problemStatementTitle: `Useful project ${suffix}`,
      solutionMedium: 'software', captainConsent: true, consents: requiredConsents, preferredProvider: 'razorpay', couponCode,
      participants: participants(size, suffix) }),
  }, env);
}

let checkoutFixtureIp = 20;
async function startCheckout(email, fullName, provider = 'razorpay') {
  const account = await db.signUpUser({ email, password: 'CaptainTestPassword123', fullName,
    phone: '9876543210', role: 'captain', consents: requiredConsents });
  return app.request('/api/squad/payment/retry', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${account.session.access_token}`, 'CF-Connecting-IP': `198.51.100.${checkoutFixtureIp++}` },
    body: JSON.stringify({ provider }),
  }, env);
}

test('hardware details entered during registration are persisted for the squad workspace', async () => {
  const previous = { ...mockStorage.config };
  Object.assign(mockStorage.config, { status: 'REGISTRATION_OPEN', public_checkout_enabled: true, min_team_size: 1, max_team_size: 5, fee_unit: 'per_team', enabled_payment_gateways: ['razorpay'] });
  const suffix = crypto.randomUUID().slice(0, 8);
  try {
    const response = await app.request('/api/registrations', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ editionSlug: '2026', teamName: `Hardware ${suffix}`, plan: 'team_pass', problemStatementTitle: `Hardware project ${suffix}`,
        solutionMedium: 'hardware', hardwareDetails: 'Battery is removable and shielded.', captainConsent: true, consents: requiredConsents, preferredProvider: 'razorpay',
        participants: [{ name: `Builder ${suffix}`, email: `hardware-${suffix}@example.test`, phone: '9876543210', participantStatus: 'independent', isCaptain: true }] }),
    }, env);
    assert.equal(response.status, 201, await response.clone().text());
    const result = await response.json();
    const team = mockStorage.teams.find((row) => row.id === result.teamId);
    assert.equal(team.hardware_details, 'Battery is removable and shielded.');
  } finally {
    Object.assign(mockStorage.config, previous);
  }
});

test('registration plans have fixed per-team price, persist plan and coupon amounts, send plan-specific email, and gate meals at check-in', async () => {
  const previous = { ...mockStorage.config };
  const previousPlans = mockStorage.config.registration_plans;
  Object.assign(mockStorage.config, { status: 'REGISTRATION_OPEN', public_checkout_enabled: true, min_team_size: 1, max_team_size: 5, fee_unit: 'per_team', enabled_payment_gateways: ['razorpay', 'cashfree'] });
  const coupon = { id: crypto.randomUUID(), edition_slug: '2026', code: `PLAN${Date.now()}`, discount_type: 'fixed', discount_value: 200, eligibility: 'anyone', eligible_email: null, eligible_team_id: null, max_redemptions: 30, is_active: true, starts_at: null, expires_at: null };
  mockStorage.discountCoupons.push(coupon);
  try {
    for (const plan of ['team_pass', 'team_pass_meals']) {
      const listPrice = plan === 'team_pass' ? 499 : 1199;
      for (const size of [1, 2, 5]) {
        for (const discounted of [false, true]) {
          const suffix = `${plan}-${size}-${discounted}-${crypto.randomUUID().slice(0, 6)}`;
          const response = await register({ plan, size, suffix, couponCode: discounted ? coupon.code : undefined });
          assert.equal(response.status, 201, await response.clone().text());
          const result = await response.json();
          const paid = listPrice - (discounted ? 200 : 0);
          assert.equal(result.payment.fee, paid);
          assert.equal(result.payment.amountSubunits, paid * 100);
          assert.equal(result.payment.originalFee, listPrice);
          assert.equal(result.payment.discount, discounted ? 200 : 0);
          assert.equal(result.payment.plan.id, plan);

          const team = mockStorage.teams.find((row) => row.id === result.teamId);
          assert.equal(result.payment.deferred, true);
          assert.equal(result.payment.orderId, undefined);
          assert.equal(team.checkout_started_at, null);
          assert.equal(mockStorage.payments.some(row => row.team_id === result.teamId), false);
          const checkout = await startCheckout(team.captain_email, team.captain_name);
          assert.equal(checkout.status, 201, await checkout.clone().text());
          const details = await checkout.json();
          const payment = mockStorage.payments.find(row => row.order_id === details.payment.orderId);
          assert.equal(team.registration_plan, plan);
          assert.equal(team.original_price, listPrice);
          assert.equal(team.coupon_discount, discounted ? 200 : 0);
          assert.equal(team.amount_paid, 0);
          assert.equal(payment.amount, paid);
          assert.equal(payment.registration_plan, plan);
          assert.equal(payment.original_amount, listPrice);
          assert.equal(payment.discount_amount, discounted ? 200 : 0);
          const reservation = mockStorage.couponRedemptions.find(row => row.team_id === team.id);
          if (discounted) {
            assert.equal(reservation.payment_order_id, payment.order_id);
            assert.equal(reservation.status, 'reserved');
          } else assert.equal(reservation, undefined);
          const insertedParticipants = mockStorage.participants.filter((row) => row.team_id === result.teamId);
          assert.equal(insertedParticipants.length, size);
          assert.ok(insertedParticipants.every((row) => row.checkin_token), 'each participant must have a check-in token');
          assert.equal(result.memberLinks.filter((row) => row.confirmationStatus === 'confirmed').length, 1);
          assert.equal(result.memberLinks.filter((row) => row.confirmationStatus === 'pending').length, size - 1);

          const email = await new ReminderService({ ...env, ALLOW_SIMULATED_EMAILS: 'true' }).sendPaymentConfirmationEmail({ teamId: team.id, teamName: team.team_name, captainEmail: team.captain_email, captainName: team.captain_name, fee: paid, plan });
          assert.equal(email.success, true);
          const emailSource = await import('node:fs/promises').then(({ readFile }) => readFile(new URL('../src/services/reminder-service.ts', import.meta.url), 'utf8'));
          assert.match(emailSource, /Plan: \$\{planName\}\. Price paid: ₹\$\{params\.fee\}/);
          if (plan === 'team_pass_meals') assert.ok(emailSource.includes('Lunch and dinner on 19 Dec are included for all registered members.'));
          else assert.ok(emailSource.includes('Food stalls on-site, pay at stall.'));

          await db.markPaymentSuccess({ orderId: payment.order_id, capturedAmountSubunits: paid * 100, capturedCurrency: 'INR' });
          assert.equal(team.amount_paid, paid);
          if (discounted) assert.equal(reservation.status, 'redeemed');
          team.status = 'confirmed';
          mockStorage.config.status = 'DEVELOPMENT';
          const mealKeys = ['meal_day1_lunch', 'meal_day1_dinner'];
          const registrationMembers = mockStorage.participants.filter((item) => item.team_id === team.id);
          for (const member of registrationMembers) member.check_in_token = member.check_in_token || member.checkin_token || member.id;
          for (const member of registrationMembers) {
            for (const key of mealKeys) {
            const allowed = plan === 'team_pass_meals';
            assert.equal((await db.getRedemptionItems('2026')).some((item) => item.key === key), true);
            if (!allowed) assert.notEqual(team.registration_plan, 'team_pass_meals');
            }
          }
          if (plan === 'team_pass_meals') {
            for (const member of registrationMembers) for (const key of mealKeys) {
              assert.equal((await db.redeemItem('2026', member.check_in_token || member.checkin_token, key)).success, true);
            }
          } else {
            await assert.rejects(db.redeemItem('2026', registrationMembers[0].check_in_token || registrationMembers[0].checkin_token, mealKeys[0]), /does not include meals/);
          }
          mockStorage.config.status = 'REGISTRATION_OPEN';
        }
      }
    }
  } finally {
    Object.assign(mockStorage.config, previous);
    mockStorage.config.registration_plans = previousPlans;
    mockStorage.discountCoupons = mockStorage.discountCoupons.filter((item) => item.id !== coupon.id);
  }
});

test('registration rejects missing and invalid plans', async () => {
  const previous = { ...mockStorage.config };
  Object.assign(mockStorage.config, { status: 'REGISTRATION_OPEN', public_checkout_enabled: true, min_team_size: 1, max_team_size: 5, enabled_payment_gateways: ['razorpay'] });
  try {
    const base = { editionSlug: '2026', teamName: 'Invalid Plan Test', problemStatementTitle: 'A useful test project', captainConsent: true, consents: requiredConsents, participants: participants(1, 'invalid') };
    for (const plan of [undefined, 'legacy_plan']) {
      const response = await app.request('/api/registrations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...base, ...(plan ? { plan } : {}) }) }, env);
      assert.equal(response.status, 400);
    }
  } finally { mockStorage.config = previous; }
});

test('five student squad on Team Pass + Meals registers and confirms payment end to end', async () => {
  const previous = { ...mockStorage.config };
  Object.assign(mockStorage.config, {
    status: 'REGISTRATION_OPEN',
    public_checkout_enabled: true,
    min_team_size: 1,
    max_team_size: 5,
    fee_unit: 'per_team',
    enabled_payment_gateways: ['razorpay'],
  });

  const suffix = crypto.randomUUID().slice(0, 8);
  const members = Array.from({ length: 5 }, (_, index) => ({
    name: `Student ${suffix} ${index + 1}`,
    email: `student-${suffix}-${index + 1}@example.test`,
    phone: `9876543${String(index).padStart(3, '0')}`,
    participantStatus: 'student',
    college: 'Swarnandhra College of Engineering and Technology',
    degree: 'B.Tech Computer Science and Engineering',
    graduationYear: 2028,
    isCaptain: index === 0,
  }));

  try {
    const response = await app.request('/api/registrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        editionSlug: '2026',
        teamName: `Astra regression ${suffix}`,
        plan: 'team_pass_meals',
        problemStatementTitle: 'AI-powered resume analyzer and candidate ranking system',
        solutionMedium: 'software',
        captainConsent: true,
        consents: requiredConsents,
        preferredProvider: 'razorpay',
        participants: members,
      }),
    }, env);

    assert.equal(response.status, 201, await response.clone().text());
    const result = await response.json();
    assert.equal(result.success, true);
    assert.equal(result.payment.plan.id, 'team_pass_meals');
    assert.equal(result.payment.fee, 1199);
    assert.equal(result.status, 'pending_payment');

    const team = mockStorage.teams.find((row) => row.id === result.teamId);
    assert.equal(mockStorage.payments.some(row => row.team_id === result.teamId), false);
    const checkout = await startCheckout(team.captain_email, team.captain_name);
    assert.equal(checkout.status, 201, await checkout.clone().text());
    const details = await checkout.json();
    const payment = mockStorage.payments.find(row => row.order_id === details.payment.orderId);
    assert.equal(mockStorage.participants.filter((row) => row.team_id === result.teamId).length, 5);
    assert.equal(mockStorage.participants.filter((row) => row.team_id === result.teamId).every((row) => row.graduation_year === 2028), true);

    await db.markPaymentSuccess({ orderId: payment.order_id, capturedAmountSubunits: 119900, capturedCurrency: 'INR' });
    assert.equal(payment.status, 'success');
    assert.equal(team.status, 'confirmed');
    assert.equal(team.amount_paid, 1199);
  } finally {
    Object.assign(mockStorage.config, previous);
  }
});
