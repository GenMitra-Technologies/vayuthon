import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkflowEmailService } from '../src/services/database/workflow-emails.ts';
import { ReminderService } from '../src/services/reminder-service.ts';

test('workflow emails format IST deadlines, escape squad names, and only complete successful sends', async (t) => {
  const base = { team_id: 'team', team_name: '<Squad>', recipient: 'captain@example.test', attempts: 2 };
  t.mock.method(WorkflowEmailService.prototype, 'claim', async () => [
    { ...base, id: 1, event_type: 'team_edit_deadline', deadline: '2026-12-01T12:30:00Z' },
    { ...base, id: 2, event_type: 'team_transfer_awaiting_member', deadline: null },
  ]);
  const markSent = t.mock.method(WorkflowEmailService.prototype, 'markSent', async () => {});
  const service = new ReminderService({
    ENVIRONMENT: 'test', USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true',
    PUBLIC_SITE_URL: 'https://test.example/',
  });
  const send = t.mock.method(service, 'sendEmail', async (message) => ({
    success: message.templateType === 'team_edit_deadline',
  }));

  await service.processWorkflowEmails();

  const [deadline, transfer] = send.mock.calls.map(call => call.arguments[0]);
  assert.match(deadline.text, /6:00\s*pm IST/i);
  assert.match(deadline.html, /&lt;Squad&gt;/);
  assert.match(deadline.text, /https:\/\/test\.example\/dashboard\//);
  assert.match(transfer.subject, /Squad transfer needs your response/);
  assert.deepEqual(markSent.mock.calls.map(call => call.arguments), [[1, 2]]);
});
