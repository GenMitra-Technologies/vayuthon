import test from 'node:test';
import assert from 'node:assert/strict';
import { CollegesService } from '../src/services/database/colleges.ts';

const id = i => 'c0000000-0000-0000-0000-' + String(i).padStart(12, '0');
function fixture({ count = 251, failLater = false, unavailable = false } = {}) {
  const rows = Array.from({ length: count }, (_, i) => ({
    id: id(i), name: 'Approved partner ' + String(i).padStart(3, '0'), logo_url: 'https://example.test/logo.png',
    logo_consent: i !== 250, partner_status: 'partner',
  }));
  const client = { from(table) {
    assert.equal(table, 'colleges');
    const filter = new Map();
    const query = {
      select(fields) { assert.equal(fields, 'id, name, city, state, logo_url, partner_status, logo_consent'); return query; },
      eq(field, value) { filter.set(field, value); return query; },
      order: () => query,
      range: async (start, end) => {
        assert.deepEqual([...filter], [['status', 'approved'], ['partner_status', 'partner']]);
        return unavailable || (failLater && start > 0)
          ? { data: null, error: {} } : { data: rows.slice(start, end + 1), error: null };
      },
      then: resolve => Promise.resolve({ data: unavailable ? null : rows.slice(0, 200), error: unavailable ? {} : null }).then(resolve),
    };
    return query;
  } };
  return new CollegesService({ assertCanExecute() {}, isLive: true, client }, {});
}

test('partner directory returns every approved partner and keeps logo consent', async () => {
  const result = await fixture().getPartnerWallColleges();
  assert.equal(result.length, 251);
  assert.equal(result.at(-1).id, id(250));
  assert.equal(result.at(-1).logoUrl, null);
  assert.equal(result[0].logoUrl, 'https://example.test/logo.png');
});

test('partner directory does not return an empty or partial success if a page fails', async () => {
  await assert.rejects(fixture({ unavailable: true }).getPartnerWallColleges(), /Unable to load partner colleges/);
  await assert.rejects(fixture({ failLater: true }).getPartnerWallColleges(), /Unable to load partner colleges/);
  assert.deepEqual(await fixture({ count: 0 }).getPartnerWallColleges(), []);
});
