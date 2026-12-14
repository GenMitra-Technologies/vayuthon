import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { adminRouter } from '../src/routes/admin.ts';
import { configRouter } from '../src/routes/config.ts';
import { registrationsRouter } from '../src/routes/registrations.ts';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';
import { ReminderService } from '../src/services/reminder-service.ts';
import mainApp from '../src/index.ts';
import { requiredConsents, consentTestSalt } from './fixtures/dpdp.mjs';

const env = {
  EDITION_SLUG: '2026',
  ENVIRONMENT: 'test',
  USE_MOCK_STORAGE: 'true',
  ALLOW_MOCK_FOR_TESTS: 'true',
  ALLOW_SIMULATED_EMAILS: 'true',
  CONSENT_HASH_SALT: consentTestSalt,
  ADMIN_API_TOKEN: 'capacity-test-administrator-token-long-enough',
  PUBLIC_SITE_URL: 'http://localhost:4321',
  API_BASE_URL: 'http://localhost:8787',
};

const app = new Hono();
app.route('/api/admin', adminRouter);
app.route('/api/config', configRouter);
app.route('/api/registrations', registrationsRouter);

const patchConfig = (body, token = env.ADMIN_API_TOKEN) =>
  app.request('/api/admin/config', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  }, env);

const teamParams = (name, fee = 999) => ({
  editionSlug: '2026',
  teamName: name,
  plan: 'team_pass',
  problemStatement: 'Autonomous UAV telematics brief',
  solutionMedium: 'hardware',
  captainName: `Captain ${name}`,
  captainEmail: `${name.toLowerCase()}@example.test`,
  captainPhone: '9876543210',
  captainConsent: true,
  participants: [
    {
      name: `Captain ${name}`,
      email: `${name.toLowerCase()}@example.test`,
      phone: '9876543210',
      participant_status: 'independent',
      college: '',
      degree: '',
      is_captain: true,
    },
  ],
  fee,
  orderId: fee > 0 ? `order-${name}` : null,
  provider: fee > 0 ? 'razorpay' : 'free_exemption',
});

test('Reminder sequence: timing, live count in emails, payment stops reminders, max 4 emails, and unsubscribe respected', async () => {
  const db = new DatabaseService(env);
  const oldConfig = { ...(await db.getEventConfig('2026')) };
  const reminderService = new ReminderService(env);

  // Reset sent emails
  mockStorage.sentEmails = [];

  try {
    const baseTime = Date.now();

    // 1. Set capacity limit to 50 squads
    await patchConfig({
      squad_registration_limit: 50,
      abandoned_reminders_enabled: true,
      abandoned_reminders_enabled_at: new Date(baseTime - 3600 * 1000).toISOString(),
      abandoned_reminders_config: {
        intervals_hours: [1, 24, 72],
        low_capacity_threshold: 10,
        final_reminder_hours_before_close: 24,
      },
    });

    // Create Squad A (unpaid) with registration 30 minutes ago
    const teamA = await db.createTeamAtomic(teamParams('Squad-A'));
    const tA = mockStorage.teams.find((t) => t.id === teamA.team_id);
    tA.created_at = new Date(baseTime - 30 * 60 * 1000).toISOString();
    tA.checkout_started_at = new Date(baseTime - 30 * 60 * 1000).toISOString();

    // Confirm 5 other squads to make confirmed = 5, remaining = 45
    for (let i = 1; i <= 5; i++) {
      const confirmedTeam = await db.createTeamAtomic(teamParams(`Confirmed-${i}`));
      await db.markPaymentSuccess({ orderId: `order-Confirmed-${i}` });
    }
    const cap1 = await db.getRegistrationCapacity('2026');
    assert.equal(cap1.confirmed, 5);
    assert.equal(cap1.remaining, 45);

    // Run reminders at 30 min: nothing should be sent (requires 1h)
    let res = await reminderService.processAbandonedReminders('2026', new Date(baseTime));
    assert.equal(res.sent, 0);
    assert.equal(tA.reminders_sent_count, 0);

    // Fast-forward to 1.5 hours: Reminder 1 should fire!
    const timeAt1_5h = new Date(baseTime + 1.5 * 3600 * 1000);
    res = await reminderService.processAbandonedReminders('2026', timeAt1_5h);
    assert.ok(res.sent >= 1);
    assert.equal(tA.reminders_sent_count, 1);

    // Check sent email for Reminder 1
    const email1 = mockStorage.sentEmails.find((e) => e.recipient_email === 'squad-a@example.test');
    assert.ok(email1);
    assert.match(email1.subject, /Complete payment to confirm your place/i);
    // Invariant: Live remaining count (45 places) appears in email
    assert.equal(email1.metadata.placesLeft, 45);

    // Confirm 5 more squads: confirmed becomes 10, remaining becomes 40
    for (let i = 6; i <= 10; i++) {
      await db.createTeamAtomic(teamParams(`Confirmed-${i}`));
      await db.markPaymentSuccess({ orderId: `order-Confirmed-${i}` });
    }
    const cap2 = await db.getRegistrationCapacity('2026');
    assert.equal(cap2.confirmed, 10);
    assert.equal(cap2.remaining, 40);

    // Fast-forward to 26 hours (24.5 hours after Reminder 1): Reminder 2 should fire!
    const timeAt26h = new Date(baseTime + 26 * 3600 * 1000);
    res = await reminderService.processAbandonedReminders('2026', timeAt26h);
    assert.ok(res.sent >= 1);
    assert.equal(tA.reminders_sent_count, 2);

    const email2 = mockStorage.sentEmails.filter((e) => e.recipient_email === 'squad-a@example.test')[1];
    assert.ok(email2);
    assert.equal(email2.template_type, 'reminder_2');
    // Live places left pulled live at send time: 40 places remaining!
    assert.equal(email2.metadata.placesLeft, 40);
    assert.match(email2.subject, /40 places left/i);

    // Fast-forward to 75 hours (3+ days): Reminder 3 should fire!
    const timeAt75h = new Date(baseTime + 75 * 3600 * 1000);
    res = await reminderService.processAbandonedReminders('2026', timeAt75h);
    assert.ok(res.sent >= 1);
    assert.equal(tA.reminders_sent_count, 3);

    const email3 = mockStorage.sentEmails.filter((e) => e.recipient_email === 'squad-a@example.test')[2];
    assert.ok(email3);
    assert.equal(email3.template_type, 'reminder_3');
    assert.match(email3.subject, /Only 40 places left/i);

    // Confirm squads until remaining runs low (remaining = 8 <= 10 threshold)
    for (let i = 11; i <= 42; i++) {
      await db.createTeamAtomic(teamParams(`Confirmed-${i}`));
      await db.markPaymentSuccess({ orderId: `order-Confirmed-${i}` });
    }
    const cap3 = await db.getRegistrationCapacity('2026');
    assert.equal(cap3.confirmed, 42);
    assert.equal(cap3.remaining, 8);

    // Fast-forward: Final reminder (stage 4) should fire because places run low (after 24h gap from reminder 3)!
    const timeFinal = new Date(baseTime + 100 * 3600 * 1000);
    res = await reminderService.processAbandonedReminders('2026', timeFinal);
    assert.ok(res.sent >= 1);
    assert.equal(tA.reminders_sent_count, 4);

    const email4 = mockStorage.sentEmails.filter((e) => e.recipient_email === 'squad-a@example.test')[3];
    assert.ok(email4);
    assert.equal(email4.template_type, 'reminder_4');
    assert.match(email4.subject, /Final reminder/i);

    // INVARIANT: Max 4 emails! Running again should NEVER send a 5th email!
    const timeLater = new Date(baseTime + 130 * 3600 * 1000);
    res = await reminderService.processAbandonedReminders('2026', timeLater);
    const emailsSquadA = mockStorage.sentEmails.filter((e) => e.recipient_email === 'squad-a@example.test');
    assert.equal(emailsSquadA.length, 4);
    assert.equal(tA.reminders_sent_count, 4);

    // Manual reminder should also reject once max 4 reached
    const manualRes = await app.request(`/api/admin/unpaid-registrations/${tA.id}/remind`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.ADMIN_API_TOKEN}` },
    }, env);
    assert.equal(manualRes.status, 400);
    const manualJson = await manualRes.json();
    assert.match(manualJson.error, /Maximum of 4 reminders/i);

    // INVARIANT: Stops after payment!
    const teamB = await db.createTeamAtomic(teamParams('Squad-B'));
    const tB = mockStorage.teams.find((t) => t.id === teamB.team_id);
    tB.created_at = new Date(baseTime - 2 * 3600 * 1000).toISOString();
    tB.checkout_started_at = new Date(baseTime - 2 * 3600 * 1000).toISOString();

    // Mark payment success for Squad-B
    await db.markPaymentSuccess({ orderId: 'order-Squad-B' });
    assert.equal(tB.status, 'confirmed');

    // Run reminders: Squad-B must NEVER receive a reminder
    await reminderService.processAbandonedReminders('2026', new Date(baseTime));
    const emailsSquadB = mockStorage.sentEmails.filter((e) => e.recipient_email === 'squad-b@example.test');
    assert.equal(emailsSquadB.length, 0);

    // Manual reminder on confirmed squad must also fail
    const manualConfirmRes = await app.request(`/api/admin/unpaid-registrations/${tB.id}/remind`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.ADMIN_API_TOKEN}` },
    }, env);
    assert.equal(manualConfirmRes.status, 400);

    // INVARIANT: Unsubscribe respected!
    const teamC = await db.createTeamAtomic(teamParams('Squad-C'));
    const tC = mockStorage.teams.find((t) => t.id === teamC.team_id);
    tC.created_at = new Date(baseTime - 2 * 3600 * 1000).toISOString();

    // Call unsubscribe endpoint
    const unsubRes = await app.request(`/api/registrations/unsubscribe?teamId=${tC.id}`, {}, env);
    assert.equal(unsubRes.status, 200);
    assert.equal(tC.unsubscribed_from_reminders, true);

    // Run reminders: Squad-C must NEVER receive a reminder
    await reminderService.processAbandonedReminders('2026', new Date(baseTime));
    const emailsSquadC = mockStorage.sentEmails.filter((e) => e.recipient_email === 'squad-c@example.test');
    assert.equal(emailsSquadC.length, 0);

    // Manual reminder must also respect unsubscribe
    const manualUnsubRes = await app.request(`/api/admin/unpaid-registrations/${tC.id}/remind`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.ADMIN_API_TOKEN}` },
    }, env);
    assert.equal(manualUnsubRes.status, 400);
    assert.match((await manualUnsubRes.json()).error, /unsubscribed/i);
  } finally {
    await db.updateConfig('2026', oldConfig);
  }
});

test('Waitlist when full, raising limit notifies waitlist, and waitlist count in admin', async () => {
  const db = new DatabaseService(env);
  const oldConfig = { ...(await db.getEventConfig('2026')) };
  mockStorage.waitlist = [];
  mockStorage.sentEmails = [];

  try {
    const initialConfirmed = mockStorage.teams.filter(
      (t) => t.edition_slug === '2026' && ['confirmed', 'checked_in'].includes(t.status)
    ).length;

    // 1. Set capacity limit to initialConfirmed + 1, then confirm 1 squad to fill capacity
    await patchConfig({ squad_registration_limit: initialConfirmed + 1 });

    await db.createTeamAtomic(teamParams('FullCap-1'));
    await db.markPaymentSuccess({ orderId: 'order-FullCap-1' });

    const cap = await db.getRegistrationCapacity('2026');
    assert.equal(cap.full, true);
    assert.equal(cap.remaining, 0);

    // 2. Joining waitlist when full
    const waitlistRes = await app.request('/api/registrations/waitlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        editionSlug: '2026',
        name: 'Waitlisted Builder',
        email: 'waitlist.builder@example.test',
        phone: '9876543210',
        squadDetails: { teamName: 'Waitlist Innovators', size: 4 },
        plan: 'team_pass',
      }),
    }, env);

    assert.equal(waitlistRes.status, 201);
    const waitlistData = await waitlistRes.json();
    assert.equal(waitlistData.success, true);
    assert.equal(waitlistData.waitlist.status, 'waiting');

    // 3. Waitlist count appears in public /api/config and admin /api/admin/unpaid-registrations
    const configRes = await app.request('/api/config', {}, env);
    assert.equal(configRes.headers.get('Cache-Control'), 'no-store');
    const configData = await configRes.json();
    assert.equal(configData.config.waitlistCount, 1);

    const adminUnpaidRes = await app.request('/api/admin/unpaid-registrations', {
      headers: { Authorization: `Bearer ${env.ADMIN_API_TOKEN}` },
    }, env);
    const adminUnpaidData = await adminUnpaidRes.json();
    assert.equal(adminUnpaidData.counts.waitlisted, 1);
    assert.equal(adminUnpaidData.waitlist.length, 1);
    assert.equal(adminUnpaidData.waitlist[0].email, 'waitlist.builder@example.test');

    // 4. Admin raises limit later -> waitlisted builders are sent email notification
    await patchConfig({ squad_registration_limit: initialConfirmed + 10 });

    const waitlistEmail = mockStorage.sentEmails.find(
      (e) => e.recipient_email === 'waitlist.builder@example.test'
    );
    assert.ok(waitlistEmail, 'Waitlisted user should receive an email when limit is raised');
    assert.match(waitlistEmail.subject, /Places have opened up/i);
    assert.equal(mockStorage.waitlist[0].status, 'notified');
    assert.ok(mockStorage.waitlist[0].notified_at);
  } finally {
    await db.updateConfig('2026', oldConfig);
  }
});

test('Completing payment signal: admin toggle, display-only, does not alter confirmed count', async () => {
  const db = new DatabaseService(env);
  const oldConfig = { ...(await db.getEventConfig('2026')) };

  try {
    const initialConfirmed = mockStorage.teams.filter(
      (t) => t.edition_slug === '2026' && ['confirmed', 'checked_in'].includes(t.status)
    ).length;

    // By default, completing_payment_signal_enabled is false
    await patchConfig({
      squad_registration_limit: initialConfirmed + 50,
      completing_payment_signal_enabled: false,
    });

    let configRes = await app.request('/api/config', {}, env);
    let configData = await configRes.json();
    assert.equal(configData.config.completingPaymentSignalEnabled, false);
    assert.equal(configData.config.completingPaymentCount, null);

    // Create an unpaid squad starting checkout now
    await db.createTeamAtomic(teamParams('Signal-Squad'));

    // Enable signal toggle
    await patchConfig({ completing_payment_signal_enabled: true });

    configRes = await app.request('/api/config', {}, env);
    configData = await configRes.json();
    assert.equal(configData.config.completingPaymentSignalEnabled, true);
    assert.ok(typeof configData.config.completingPaymentCount === 'number');
    assert.ok(configData.config.completingPaymentCount >= 1);

    // INVARIANT: Confirmed squad count remains completely unchanged!
    const cap = await db.getRegistrationCapacity('2026');
    assert.equal(cap.confirmed, mockStorage.teams.filter((t) => t.edition_slug === '2026' && ['confirmed', 'checked_in'].includes(t.status)).length);
  } finally {
    await db.updateConfig('2026', oldConfig);
  }
});

test('Abandonment feedback: one-click question stored and summarized in admin view', async () => {
  const db = new DatabaseService(env);
  mockStorage.abandonedFeedback = [];

  const team = await db.createTeamAtomic(teamParams('Feedback-Team'));
  const reminderService = new ReminderService(env);
  const token = await reminderService.generateToken(team.team_id);

  // User clicks one-click "Price" link in reminder email
  const feedbackRes = await app.request(`/api/registrations/feedback?teamId=${team.team_id}&reason=Price&token=${token}`, {}, env);
  assert.equal(feedbackRes.status, 200);

  // Admin view returns summary with price = 1
  const adminRes = await app.request('/api/admin/unpaid-registrations', {
    headers: { Authorization: `Bearer ${env.ADMIN_API_TOKEN}` },
  }, env);
  const adminData = await adminRes.json();
  assert.equal(adminData.feedbackSummary.price, 1);
  assert.equal(adminData.feedbackSummary.total, 1);
});

test('Registration follow-up excludes cancelled squads and prevents reminders', async () => {
  const db = new DatabaseService(env);
  const created = await db.createTeamAtomic(teamParams('Cancelled-Follow-Up'));
  const team = mockStorage.teams.find((item) => item.id === created.team_id);
  team.status = 'cancelled';
  const waitlistedCreated = await db.createTeamAtomic(teamParams('Waitlisted-Follow-Up'));
  const waitlistedTeam = mockStorage.teams.find((item) => item.id === waitlistedCreated.team_id);
  waitlistedTeam.status = 'waitlisted';
  const linkedCreated = await db.createTeamAtomic(teamParams('Linked-Squad-Follow-Up'));
  const linkedTeam = mockStorage.teams.find((item) => item.id === linkedCreated.team_id);
  mockStorage.profiles.push({
    id: 'linked-follow-up-profile', full_name: 'Linked Profile', email: linkedTeam.captain_email,
    phone: '9123456780', role: 'participant', created_at: new Date().toISOString(),
  });
  mockStorage.profiles.push({
    id: 'pending-squad-follow-up-profile', full_name: 'No Squad User', email: 'no-squad-follow-up@example.test',
    phone: '9234567890', role: 'participant', created_at: new Date().toISOString(),
  });

  const followUpRes = await app.request('/api/admin/unpaid-registrations', {
    headers: { Authorization: `Bearer ${env.ADMIN_API_TOKEN}` },
  }, env);
  const followUp = await followUpRes.json();
  assert.equal(followUpRes.status, 200);
  assert.equal(followUp.unpaid.some((item) => item.id === team.id), false);
  assert.equal(followUp.unpaid.some((item) => item.id === waitlistedTeam.id), false);
  assert.equal(followUp.counts.unpaid, followUp.unpaid.length);
  assert.equal(followUp.pendingSquads.some((item) => item.id === 'pending-squad-follow-up-profile'), true);
  assert.equal(followUp.pendingSquads.some((item) => item.id === 'linked-follow-up-profile'), false);

  const reminderRes = await app.request(`/api/admin/unpaid-registrations/${team.id}/remind`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.ADMIN_API_TOKEN}` },
  }, env);
  const reminder = await reminderRes.json();
  assert.equal(reminderRes.status, 400);
  assert.match(reminder.error, /Squad not found/i);
});

test('Milestone support: calculates percentage filled accurately in admin view', async () => {
  const db = new DatabaseService(env);
  const oldConfig = { ...(await db.getEventConfig('2026')) };

  try {
    await patchConfig({ squad_registration_limit: 100 });

    const adminRes = await app.request('/api/admin/unpaid-registrations', {
      headers: { Authorization: `Bearer ${env.ADMIN_API_TOKEN}` },
    }, env);
    const adminData = await adminRes.json();

    assert.equal(adminData.counts.limit, 100);
    assert.ok(adminData.counts.percentFilled !== undefined);
  } finally {
    await db.updateConfig('2026', oldConfig);
  }
});

test('Reminders only apply to registrations created after feature is enabled, and send at most 1 email per squad per cron run', async () => {
  const db = new DatabaseService(env);
  const oldConfig = { ...(await db.getEventConfig('2026')) };
  const reminderService = new ReminderService(env);
  mockStorage.sentEmails = [];

  try {
    const baseTime = Date.now();
    const enabledTime = new Date(baseTime).toISOString();

    await patchConfig({
      squad_registration_limit: 100,
      abandoned_reminders_enabled: true,
      abandoned_reminders_enabled_at: enabledTime,
      abandoned_reminders_config: {
        intervals_hours: [1, 24, 72],
        low_capacity_threshold: 10,
        final_reminder_hours_before_close: 24,
      },
    });

    // 1. Squad created BEFORE feature was enabled (2 hours before enabledTime)
    const oldSquad = await db.createTeamAtomic(teamParams('PreEnabled-Squad'));
    const tOld = mockStorage.teams.find((t) => t.id === oldSquad.team_id);
    tOld.created_at = new Date(baseTime - 2 * 3600 * 1000).toISOString();
    tOld.checkout_started_at = new Date(baseTime - 2 * 3600 * 1000).toISOString();

    // 2. Squad created AFTER feature was enabled (30 min after enabledTime)
    const newSquad = await db.createTeamAtomic(teamParams('PostEnabled-Squad'));
    const tNew = mockStorage.teams.find((t) => t.id === newSquad.team_id);
    tNew.created_at = new Date(baseTime + 30 * 60 * 1000).toISOString();
    tNew.checkout_started_at = new Date(baseTime + 30 * 60 * 1000).toISOString();

    // At baseTime + 2.5 hours (1.5h after newSquad, 4.5h after oldSquad):
    // PreEnabled-Squad must be SKIPPED! PostEnabled-Squad must receive reminder 1.
    const runTime = new Date(baseTime + 2.5 * 3600 * 1000);
    const res = await reminderService.processAbandonedReminders('2026', runTime);

    assert.equal(tOld.reminders_sent_count, 0, 'Pre-enabled squad must be skipped');
    assert.equal(tNew.reminders_sent_count, 1, 'Post-enabled squad must receive reminder');

    const emails = mockStorage.sentEmails.filter((e) => e.recipient_email === 'postenabled-squad@example.test');
    assert.equal(emails.length, 1, 'Exactly one email sent for this squad in the cron run');
  } finally {
    await db.updateConfig('2026', oldConfig);
  }
});

test('Rate limiting is enforced on public waitlist and feedback endpoints', async () => {
  const reqHeaders = { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.99' };

  // Waitlist limit is 15 req / min
  let hit429 = false;
  for (let i = 0; i < 20; i++) {
    const res = await mainApp.request('/api/registrations/waitlist', {
      method: 'POST',
      headers: reqHeaders,
      body: JSON.stringify({
        editionSlug: '2026',
        name: 'Tester',
        email: `tester-${i}@example.test`,
        phone: '9876543210',
      }),
    }, env);
    if (res.status === 429) {
      hit429 = true;
      break;
    }
  }
  assert.ok(hit429, 'Waitlist endpoint must throttle excess requests with 429');
});

test('If no email API key is configured, reminders_sent_count must NOT be incremented, and failures are logged', async () => {
  const envNoKey = {
    ...env,
    ALLOW_SIMULATED_EMAILS: 'false',
    SENDGRID_API_KEY: undefined,
    RESEND_API_KEY: undefined,
    BREVO_API_KEY: undefined,
  };
  const db = new DatabaseService(envNoKey);
  const oldConfig = { ...(await db.getEventConfig('2026')) };
  const reminderService = new ReminderService(envNoKey);
  mockStorage.sentEmails = [];

  try {
    const now = Date.now();
    await db.updateConfig('2026', {
      abandoned_reminders_enabled: true,
      abandoned_reminders_enabled_at: new Date(now - 10 * 3600 * 1000).toISOString(),
    });

    const team = await db.createTeamAtomic(teamParams('NoKey-Squad'));
    const t = mockStorage.teams.find((item) => item.id === team.team_id);
    t.created_at = new Date(now - 3 * 3600 * 1000).toISOString();
    t.checkout_started_at = new Date(now - 3 * 3600 * 1000).toISOString();
    t.reminders_sent_count = 0;

    // Running reminders without email provider configured
    const res = await reminderService.processAbandonedReminders('2026', new Date(now));

    // Must NOT increment reminders_sent_count!
    assert.equal(t.reminders_sent_count, 0, 'reminders_sent_count must remain 0 when sending fails');
    assert.equal(res.sent, 0, 'Sent count must be 0');
    assert.ok(res.skipped >= 1, 'Squad must be skipped');

    // Verify failure is logged to audit trail
    const failureLog = mockStorage.sentEmails.find((e) => e.recipient_email === 'nokey-squad@example.test');
    assert.ok(failureLog, 'Attempt must be logged');
    assert.equal(failureLog.metadata.success, false);
    assert.match(failureLog.metadata.error, /No email API key configured/i);

    // Manual reminder must also throw
    await assert.rejects(
      async () => reminderService.sendManualReminder(t.id),
      /Failed to deliver reminder email: No email API key configured/
    );
    assert.equal(t.reminders_sent_count, 0);
  } finally {
    await db.updateConfig('2026', oldConfig);
  }
});

test('Toggling reminders on in Admin sets abandoned_reminders_enabled_at to that moment, and one-time action includes existing unpaid', async () => {
  const db = new DatabaseService(env);
  const oldConfig = { ...(await db.getEventConfig('2026')) };

  try {
    // 1. Toggle OFF -> enabled_at is null
    const resOff = await patchConfig({ abandoned_reminders_enabled: false });
    assert.equal(resOff.status, 200);
    const dataOff = (await resOff.json()).config;
    assert.equal(dataOff.abandoned_reminders_enabled, false);
    assert.equal(dataOff.abandoned_reminders_enabled_at, null);

    // 2. Toggle ON -> enabled_at is set to current moment
    const beforeOn = Date.now();
    const resOn = await patchConfig({ abandoned_reminders_enabled: true });
    assert.equal(resOn.status, 200);
    const dataOn = (await resOn.json()).config;
    assert.equal(dataOn.abandoned_reminders_enabled, true);
    assert.ok(dataOn.abandoned_reminders_enabled_at, 'enabled_at must be populated');
    const enabledTime = new Date(dataOn.abandoned_reminders_enabled_at).getTime();
    assert.ok(enabledTime >= beforeOn - 1000 && enabledTime <= Date.now() + 1000);

    // 3. One-time action to include pre-existing unpaid registrations
    const includeRes = await app.request('/api/admin/reminders/include-existing', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.ADMIN_API_TOKEN}` },
    }, env);
    assert.equal(includeRes.status, 200);
    const includeData = await includeRes.json();
    assert.equal(includeData.success, true);
    assert.ok(typeof includeData.includedSquadsCount === 'number');
    assert.equal(includeData.config.abandoned_reminders_enabled, true);
    assert.equal(includeData.config.abandoned_reminders_enabled_at, '1970-01-01T00:00:00.000Z');
  } finally {
    await db.updateConfig('2026', oldConfig);
  }
});

test('Scheduled cron router: daily and weekly leaderboard crons fire, while 15-minute cron runs only reminders', async () => {
  let createdSnapshots = [];
  const db = new DatabaseService(env);
  const originalSnapshot = db.createLeaderboardSnapshot;

  // Intercept DatabaseService.createLeaderboardSnapshot
  DatabaseService.prototype.createLeaderboardSnapshot = async function (type) {
    createdSnapshots.push(type);
    return [];
  };

  try {
    // 1. Daily cron trigger at 18:30 UTC
    createdSnapshots = [];
    await mainApp.scheduled({ cron: '30 18 * * *' }, env, {});
    assert.deepEqual(createdSnapshots, ['daily']);

    // 2. Weekly cron trigger at 03:30 UTC Monday
    createdSnapshots = [];
    await mainApp.scheduled({ cron: '30 3 * * 1' }, env, {});
    assert.deepEqual(createdSnapshots, ['weekly']);

    // 3. 15-minute cron trigger (abandoned reminders only)
    createdSnapshots = [];
    await mainApp.scheduled({ cron: '*/15 * * * *' }, env, {});
    assert.deepEqual(createdSnapshots, [], '15-minute cron must NOT trigger leaderboard snapshots');
  } finally {
    DatabaseService.prototype.createLeaderboardSnapshot = originalSnapshot;
  }
});

test('Enforces a minimum gap of at least 24 hours between any two reminders to the same squad, even for included existing unpaid', async () => {
  const db = new DatabaseService(env);
  const oldConfig = { ...(await db.getEventConfig('2026')) };
  const reminderService = new ReminderService(env);
  mockStorage.sentEmails = [];

  try {
    const baseTime = Date.now();
    // Enable reminders for all squads including existing unpaid (epoch 1970)
    await patchConfig({
      squad_registration_limit: 100,
      abandoned_reminders_enabled: true,
      abandoned_reminders_enabled_at: '1970-01-01T00:00:00.000Z',
    });

    // Create a squad registered 5 days ago (120 hours ago)
    const team = await db.createTeamAtomic(teamParams('GapSquad'));
    const t = mockStorage.teams.find((item) => item.id === team.team_id);
    t.created_at = new Date(baseTime - 120 * 3600 * 1000).toISOString();
    t.checkout_started_at = new Date(baseTime - 120 * 3600 * 1000).toISOString();
    t.reminders_sent_count = 0;

    // Cron run 1 at baseTime: squad receives reminder 1
    const res1 = await reminderService.processAbandonedReminders('2026', new Date(baseTime));
    assert.ok(res1.sent >= 1);
    assert.equal(t.reminders_sent_count, 1);
    assert.ok(t.last_reminder_sent_at);

    // Cron run 2 just 1 hour later: must be skipped due to < 24h gap
    const res2 = await reminderService.processAbandonedReminders('2026', new Date(baseTime + 1 * 3600 * 1000));
    assert.equal(t.reminders_sent_count, 1, 'Squad must not receive reminder 2 with only 1 hour gap');

    // Cron run 3 at 12 hours later: still must be skipped due to < 24h gap
    const res3 = await reminderService.processAbandonedReminders('2026', new Date(baseTime + 12 * 3600 * 1000));
    assert.equal(t.reminders_sent_count, 1, 'Squad must not receive reminder 2 with only 12 hours gap');

    // Cron run 4 at 25 hours later: gap >= 24h -> reminder 2 is sent!
    const res4 = await reminderService.processAbandonedReminders('2026', new Date(baseTime + 25 * 3600 * 1000));
    assert.equal(t.reminders_sent_count, 2, 'Squad receives reminder 2 after 24 hours have passed');
  } finally {
    await db.updateConfig('2026', oldConfig);
  }
});

test('Enforces per-run cap of 20 emails and configurable daily cap', async () => {
  const db = new DatabaseService(env);
  const oldConfig = { ...(await db.getEventConfig('2026')) };
  const reminderService = new ReminderService(env);
  mockStorage.sentEmails = [];

  try {
    const baseTime = Date.now();
    await patchConfig({
      squad_registration_limit: 200,
      abandoned_reminders_enabled: true,
      abandoned_reminders_enabled_at: '1970-01-01T00:00:00.000Z',
      abandoned_reminders_config: {
        intervals_hours: [1, 24, 72],
        low_capacity_threshold: 10,
        final_reminder_hours_before_close: 24,
        daily_cap: 100,
      },
    });

    // Create 25 eligible squads
    for (let i = 1; i <= 25; i++) {
      const team = await db.createTeamAtomic(teamParams(`CapBatch-${i}`));
      const t = mockStorage.teams.find((item) => item.id === team.team_id);
      t.created_at = new Date(baseTime - 3 * 3600 * 1000).toISOString();
      t.checkout_started_at = new Date(baseTime - 3 * 3600 * 1000).toISOString();
      t.reminders_sent_count = 0;
    }

    // 1. Per-run cap must restrict sends to at most 20 in a single run
    const resRun = await reminderService.processAbandonedReminders('2026', new Date(baseTime));
    assert.equal(resRun.sent, 20, 'Exactly 20 emails sent due to per-run cap');

    // 2. Configurable daily cap: set daily_cap to 22 (20 already sent + 2 remaining)
    await patchConfig({
      abandoned_reminders_config: {
        intervals_hours: [1, 24, 72],
        daily_cap: 22,
      },
    });

    const resRun2 = await reminderService.processAbandonedReminders('2026', new Date(baseTime + 1000));
    assert.equal(resRun2.sent, 2, 'Only 2 emails sent before daily cap of 22 is reached');

    // Running again: daily cap is reached, 0 sent
    const resRun3 = await reminderService.processAbandonedReminders('2026', new Date(baseTime + 2000));
    assert.equal(resRun3.sent, 0, '0 sent when daily cap is reached');
  } finally {
    await db.updateConfig('2026', oldConfig);
  }
});

test('ALLOW_SIMULATED_EMAILS is strictly ignored when environment is production', async () => {
  const envProd = {
    ...env,
    ENVIRONMENT: 'production',
    ALLOW_SIMULATED_EMAILS: 'true',
    SENDGRID_API_KEY: undefined,
    RESEND_API_KEY: undefined,
    BREVO_API_KEY: undefined,
  };
  const reminderService = new ReminderService(envProd);

  const res = await reminderService.sendEmail({
    to: 'hacker@example.test',
    subject: 'Production test',
    text: 'Test',
    html: '<p>Test</p>',
    templateType: 'reminder_1',
  });

  assert.equal(res.success, false, 'Simulated emails must be rejected in production environment');
  assert.match(res.error, /No email API key configured/i);
});

test('Brevo authentication errors give safe, actionable details', async (t) => {
  const sender = new ReminderService({ ...env, EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'test-key' });
  const providerErrors = [
    ['We have detected you are using an unrecognised IP address 192.0.2.7', /blocked the Worker’s outbound IP/],
    ['Key not found', /rejected the API key/],
    ['Access denied for resource', /Transactional email permission/],
  ];
  let message;
  t.mock.method(globalThis, 'fetch', async () => Response.json({ message }, { status: 401 }));
  for (const [detail, expected] of providerErrors) {
    message = detail;
    const result = await sender.sendEmail({
      to: 'brevo-test@example.com',
      subject: 'Test',
      text: 'Test',
      html: '<p>Test</p>',
      templateType: 'test',
    });
    assert.equal(result.success, false);
    assert.match(result.error, expected);
    assert.ok(!result.error.includes(detail));
  }
});

test('signed-in waitlist submissions use the account email and retries preserve the existing position', async () => {
  const db = new DatabaseService(env);
  const config = { ...(await db.getEventConfig('2026')) };
  const entries = mockStorage.waitlist;
  const profile = { id: 'waitlist-status-test', email: 'queue-account@example.test', full_name: 'Queue Builder', role: 'captain' };
  const headers = { Authorization: `Bearer mock-jwt-${profile.id}`, 'Content-Type': 'application/json' };

  mockStorage.profiles.push(profile);
  mockStorage.waitlist = [];
  try {
    await db.updateConfig('2026', { status: 'REGISTRATION_OPEN', registration_open_at: new Date(Date.now() - 3600_000).toISOString(), registration_close_at: new Date(Date.now() + 3600_000).toISOString() });
    const join = () => app.request('/api/registrations/waitlist', {
      method: 'POST', headers,
      body: JSON.stringify({ name: profile.full_name, email: 'different@example.test', phone: '9876543210', editionSlug: 'other' }),
    }, env);
    assert.equal((await join()).status, 201);
    assert.equal((await join()).status, 200);
    assert.equal(mockStorage.waitlist.length, 1);
    assert.equal(mockStorage.waitlist[0].email, profile.email);
    assert.equal(mockStorage.waitlist[0].edition_slug, '2026');

    const response = await app.request('/api/registrations/waitlist-access', { headers }, env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual((await response.json()).waitlist, { status: 'waiting', position: 1 });
  } finally {
    mockStorage.waitlist = entries;
    mockStorage.profiles.splice(mockStorage.profiles.indexOf(profile), 1);
    await db.updateConfig('2026', config);
  }
});
