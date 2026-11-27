import assert from 'node:assert/strict';
import test from 'node:test';
import { contentRouter } from '../src/routes/content.ts';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';

test('event announcements enforce the audience on public and authenticated feeds', async t => {
  const edition = 'announcement-audience-test';
  const fixtures = ['all', 'public', 'captains', 'judges'].map(target_audience => ({
    id: target_audience,
    edition_slug: edition,
    target_audience,
    is_active: true,
    created_at: '2026-11-27T00:00:00Z',
  }));
  mockStorage.announcements.push(...fixtures, { ...fixtures[0], id: 'hidden', is_active: false });
  t.after(() => {
    mockStorage.announcements = mockStorage.announcements.filter(item => item.edition_slug !== edition);
  });
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async role => ({ id: role, role }));
  const env = { EDITION_SLUG: edition, ENVIRONMENT: 'test' };

  async function request(path, role) {
    return contentRouter.request(path, { headers: role ? { Authorization: `Bearer ${role}` } : {} }, env);
  }

  async function audiences(path, role) {
    const response = await request(path, role);
    assert.equal(response.status, 200);
    if (role) assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    return (await response.json()).announcements.map(item => item.id).sort();
  }

  assert.deepEqual(await audiences('/announcements'), ['all', 'public']);
  assert.equal((await request('/dashboard-announcements')).status, 401);
  assert.deepEqual(await audiences('/dashboard-announcements?role=captain', 'participant'), ['all']);
  assert.deepEqual(await audiences('/dashboard-announcements', 'captain'), ['all', 'captains']);
  assert.deepEqual(await audiences('/dashboard-announcements', 'judge'), ['all', 'judges']);
});
