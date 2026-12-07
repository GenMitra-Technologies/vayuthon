import test from 'node:test';
import assert from 'node:assert/strict';
import { EventContentService } from '../src/services/database/event-content.ts';
import { mockStorage } from '../src/services/database/mock-storage.ts';

const fixture = ({ error = {}, list = null } = {}) => new EventContentService({
  assertCanExecute() {}, isLive: true, client: { from() {
    const query = {
      select: () => query, eq: () => query, order: () => query, in: () => query,
      insert: () => query, update: () => query, delete: () => query,
      single: async () => ({ data: list, error }),
      then: resolve => Promise.resolve({ data: list, error }).then(resolve),
    };
    return query;
  } },
}, {});

test('admin event editors do not accept fallback content as a verified schedule, prize, rule, or announcement list', async () => {
  const service = fixture();
  for (const getter of ['getSchedule', 'getPrizes', 'getRules', 'getAnnouncements']) {
    await assert.rejects(service[getter]('2026', true), /Unable to load/);
  }
  await assert.rejects(service.getCredibilityContent(true), /Unable to load published contact settings/);
});

test('a verified empty admin list stays empty while public schedule still has its approved fallback', async () => {
  const live = fixture({ error: null, list: [] });
  for (const getter of ['getSchedule', 'getPrizes', 'getRules', 'getAnnouncements']) {
    assert.deepEqual(await live[getter]('2026', true), []);
  }
  assert.deepEqual(await live.getCredibilityContent(true), {});
  const failing = fixture();
  assert.deepEqual(await failing.getSchedule('2026', false), mockStorage.scheduleItems.filter(item => item.edition_slug === '2026' && item.is_active).sort((a,b) => a.day_number - b.day_number || a.display_order - b.display_order));
});

test('failed live edits never confirm success or modify fallback schedule, rules, or prizes', async () => {
  const baseline = {
    schedules: structuredClone(mockStorage.scheduleItems),
    rules: structuredClone(mockStorage.rules),
    prizes: structuredClone(mockStorage.prizes),
  };
  const service = fixture();
  try {
    await assert.rejects(service.createScheduleItem('2026', { title: 'Fixture update' }), /Could not save the schedule/);
    await assert.rejects(service.updateScheduleItem(baseline.schedules[0]?.id, { title: 'Fixture update' }), /Could not update the schedule/);
    await assert.rejects(service.deleteScheduleItem(baseline.schedules[0]?.id), /Could not delete the schedule/);
    await assert.rejects(service.createRule('2026', { section_title: 'Fixture rule' }), /Could not save the rule/);
    await assert.rejects(service.updateRule(baseline.rules[0]?.id, { section_title: 'Fixture rule' }), /Could not update the rule/);
    await assert.rejects(service.deleteRule(baseline.rules[0]?.id), /Could not delete the rule/);
    await assert.rejects(service.deletePrize(baseline.prizes[0]?.id), /Could not delete the prize/);
    assert.deepEqual(mockStorage.scheduleItems, baseline.schedules);
    assert.deepEqual(mockStorage.rules, baseline.rules);
    assert.deepEqual(mockStorage.prizes, baseline.prizes);
  } finally {
    mockStorage.scheduleItems = baseline.schedules;
    mockStorage.rules = baseline.rules;
    mockStorage.prizes = baseline.prizes;
  }
});

test('no affected live row does not confirm a deletion', async () => {
  const empty = fixture({ error: null, list: [] });
  assert.equal(await empty.deleteScheduleItem('fixture-missing'), false);
  assert.equal(await empty.deleteRule('fixture-missing'), false);
  assert.equal(await empty.deletePrize('fixture-missing'), false);
});

test('live timetable can require a verified public schedule without breaking offline fallback', async () => {
  const failing = fixture();
  await assert.rejects(failing.getSchedule('2026', false, { strict: true }), /Unable to load the schedule/);
  const ready = fixture({ error: null, list: [] });
  assert.deepEqual(await ready.getSchedule('2026', false, { strict: true }), []);
  const local = new EventContentService({ assertCanExecute() {}, isLive: false, client: null }, {});
  assert.deepEqual(await local.getSchedule('2026', false, { strict: true }), await local.getSchedule('2026', false));
});
