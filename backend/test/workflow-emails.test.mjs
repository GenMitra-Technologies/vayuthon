import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkflowEmailService } from '../src/services/database/workflow-emails.ts';
import { ReminderService } from '../src/services/reminder-service.ts';
import { confirmOnSitePaymentWithEmail } from '../src/routes/payments.ts';

test('workflow emails format IST deadlines, escape squad names, and only complete successful sends', async (t) => {
  const base = { team_id: 'team', team_name: '<Squad>', recipient: 'captain@example.test', attempts: 2 };
  t.mock.method(WorkflowEmailService.prototype, 'claim', async () => [
    { ...base, id: 1, event_type: 'team_edit_deadline', deadline: '2026-12-01T12:30:00Z' },
    { ...base, id: 2, event_type: 'team_transfer_awaiting_member', deadline: null },
    { ...base, id: 3, team_id: null, team_name: '', event_type: 'waitlist_signup', deadline: null },
  ]);
  const markSent = t.mock.method(WorkflowEmailService.prototype, 'markSent', async () => {});
  const service = new ReminderService({
    ENVIRONMENT: 'test', USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true',
    PUBLIC_SITE_URL: 'https://test.example/',
  });
  const send = t.mock.method(service, 'sendEmail', async (message) => ({
    success: message.templateType !== 'team_transfer_awaiting_member',
  }));

  await service.processWorkflowEmails();

  const [deadline, transfer, waitlist] = send.mock.calls.map(call => call.arguments[0]);
  assert.match(deadline.text, /6:00\s*pm IST/i);
  assert.match(deadline.html, /&lt;Squad&gt;/);
  assert.match(deadline.text, /https:\/\/test\.example\/dashboard\//);
  assert.match(transfer.subject, /Squad transfer needs your response/);
  assert.match(waitlist.subject, /on the waitlist/);
  assert.doesNotMatch(waitlist.text, /Squad:|dashboard/);
  assert.equal(waitlist.teamId, undefined);
  assert.deepEqual(markSent.mock.calls.map(call => call.arguments), [[1, 2], [3, 2]]);
});

test('on-site confirmation emails the recorded amount once when a collection is confirmed', async (t) => {
  const env = { ENVIRONMENT: 'test', USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true' };
  const team = { id: 'team', team_name: 'Squad', captain_email: 'captain@example.test', captain_name: 'Captain' };
  const db = {
    confirmCashPayment: t.mock.fn(async () => ({ teamId: team.id, duplicate: false })),
    getPayment: t.mock.fn(async () => ({ amount: '499' })),
    getTeamById: async () => team,
  };
  db.confirmCashPayment.mock.mockImplementationOnce(async () => ({ teamId: team.id, duplicate: true }), 1);
  const send = t.mock.method(ReminderService.prototype, 'sendPaymentConfirmationEmail', async () => ({ success: true }));
  t.mock.method(ReminderService.prototype, 'dispatchAmbassadorMilestones', async () => {});

  await confirmOnSitePaymentWithEmail(env, db, 'cash_order', 'staff', 'upi', 'utr123');
  await confirmOnSitePaymentWithEmail(env, db, 'cash_order', 'staff', 'upi', 'utr123');

  assert.equal(db.getPayment.mock.callCount(), 1);
  assert.equal(send.mock.callCount(), 1);
  assert.equal(send.mock.calls[0].arguments[0].fee, 499);
  assert.equal(send.mock.calls[0].arguments[0].captainEmail, team.captain_email);
});
