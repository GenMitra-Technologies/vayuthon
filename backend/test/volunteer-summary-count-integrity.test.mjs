import test from 'node:test';
import assert from 'node:assert/strict';
import { CheckInService } from '../src/services/database/check-in.ts';

function fixture(total, checked) {
  return new CheckInService({
    isLive: true,
    assertCanExecute() {},
    client: { from: () => ({
      select: () => ({
        then: resolve => Promise.resolve({ count: total, error: null }).then(resolve),
        not: async (...predicate) => {
          assert.deepEqual(predicate, ['checked_in_at', 'is', null]);
          return { count: checked, error: null };
        },
      }),
    }) },
  }, {});
}

test('volunteer summary rejects missing or inconsistent counts instead of presenting verified numbers', async () => {
  for (const [total, checked] of [[null, 0], [12, null], [4, 5], [-1, 0], [12, 0.5]]) {
    await assert.rejects(fixture(total, checked).getVolunteerCheckInSummary(), /Unable to verify volunteer check-in counts/);
  }
  assert.deepEqual(await fixture(0, 0).getVolunteerCheckInSummary(), {
    totalParticipants: 0, checkedInCount: 0, pendingCount: 0,
  });
  assert.deepEqual(await fixture(12, 5).getVolunteerCheckInSummary(), {
    totalParticipants: 12, checkedInCount: 5, pendingCount: 7,
  });
});
