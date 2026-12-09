import test from 'node:test';
import assert from 'node:assert/strict';
import { ReminderService } from '../src/services/reminder-service.ts';

test('reminder previews direct saved, started and draft squads to the right next step', async () => {
  const reminders = new ReminderService({
    ENVIRONMENT: 'test',
    PUBLIC_SITE_URL: 'https://site.example.test/',
    API_BASE_URL: 'https://api.example.test/',
    CONSENT_HASH_SALT: 'synthetic-reminder-test',
  });
  const team = { id: 'copy-fixture', team_name: 'Fixture <Squad>', captain_name: 'Test Captain', status: 'pending_payment' };
  const render = (record, stage = 1) => reminders.buildReminderContent({ team: { ...team, ...record }, stage, placesLeft: 11, capacityLimit: 30 });
  const saved = await render({ payments: [
    { status: 'failed', plan_change_retired_at: '2026-12-08' },
    { status: 'created', upgrade_for_plan: 'team_pass_meals' },
  ] });
  assert.match(saved.text, /Start checkout: https:\/\/site\.example\.test\/dashboard\/#payment/);
  assert.match(saved.html, />Start checkout &rarr;</);
  assert.match(saved.html, /Fixture &lt;Squad&gt;/);
  assert.match(saved.text, /checkout has not started/);
  assert.match(saved.text, /Unsubscribe from reminder emails: https:\/\/api\.example\.test\/api\//);

  const started = await render({ payments: [{ status: 'created' }] }, 4);
  assert.match(started.text, /Continue payment: https:\/\/site\.example\.test\/dashboard\/#payment/);
  assert.match(started.text, /If you were already charged, check payment status/);
  assert.match(started.html, />Continue payment &rarr;</);
  assert.doesNotMatch(started.text, /before registration closes|closing shortly/);

  const draft = await render({ status: 'draft', payments: [] });
  assert.match(draft.text, /Review squad registration: https:\/\/site\.example\.test\/dashboard\/#squad/);
  assert.doesNotMatch(draft.text, /squad is saved|Start checkout/);
  assert.match(draft.html, />Review squad registration &rarr;</);
});
