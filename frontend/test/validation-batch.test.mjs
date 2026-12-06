import test from 'node:test';
import assert from 'node:assert/strict';
import { validateProjectSubmission, validateFullName } from '../src/utils/validations.ts';
import { formatCalendarDate, formatCalendarDateShort } from '../src/utils/timezone.ts';

test('Repository validation matches hostname rather than URL substring', () => {
  const check = url => validateProjectSubmission('Project', 'A valid summary', url).valid;
  for (const url of ['https://example.com/github.com', 'https://github.com.example.com/a/b', 'https://github.com@example.com/a/b']) assert.equal(check(url), false);
  for (const url of ['https://github.com/a/b', 'https://gitlab.com/a/b', 'https://www.github.com/a/b']) assert.equal(check(url), true);
});
test('Calendar formatters preserve invalid dates without rollover', () => {
  for (const format of [formatCalendarDate, formatCalendarDateShort]) {
    for (const date of ['2026-02-30', '2026-13-01', '2026-01-00', '2026-1-01', '2026-01-01x']) assert.equal(format(date), date);
    assert.notEqual(format('2028-02-29'), '2028-02-29');
    assert.equal(format(null), 'To be announced');
  }
});
test('Full name guidance includes permitted apostrophes', () => {
  assert.equal(validateFullName("O'Connor").valid, true);
  assert.match(validateFullName('Name123').error, /apostrophes/);
});
