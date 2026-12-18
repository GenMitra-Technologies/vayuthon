import test from 'node:test';
import assert from 'node:assert/strict';
import { mockStorage } from '../src/services/database/mock-storage.ts';
import { NOTICE_VERSION } from '../src/services/consent.ts';
import { CredentialsService } from '../src/services/database/credentials.ts';

const edition = 'fixture-edition';
function fixture({ failingPage = false } = {}) {
  const teamRows = Array.from({ length: 1001 }, (_, i) => ({
    id: `team-${String(i).padStart(4, '0')}`, team_name: 'Fixture squad',
  }));
  const rows = {
    teams: teamRows,
    submissions: [{ team_id: 'team-1000', edition_slug: edition, status: 'submitted' }],
    participants: teamRows.map((_, i) => ({
      id: `${String(i).padStart(8, '0')}-fixture`, name: 'Fixture builder',
      email: `builder-${i}@example.test`, team_id: 'team-1000', age_category: 'adult', checked_in_at: i === 1000 ? '2026-12-19T03:00:00Z' : null,
      confirmation_status: (i === 1000 || (failingPage && i === 0)) ? 'confirmed' : 'pending',
    })),
    podium_locks: [{
      is_published: true,
      ranking_data: [{ teamId: 'team-1000', rank: 1 }],
      prize_mappings: [{ teamId: 'team-1000', rank: 1, prizeId: 'prize' }],
    }],
    prizes: [{ id: 'prize', rank_or_title: 'Fixture award' }, { id: 'special', rank_or_title: 'Best Hardware', category: 'special_award', is_active: true }],
    verifiable_credentials: [],
  };
  const writes = [];
  const client = { from(table) {
    const pool = rows[table];
    let ordered = false;
    let deleting = false;
    let statuses = [];
    let editionFilter;
    const query = {
      select: () => query,
      eq(key, value) { if (key === 'edition_slug') { assert.equal(value, edition); editionFilter = value; } return query; },
      in(key, values) { if (key === 'status') statuses = values; return query; }, neq: () => query,
      order(key) { ordered = key === 'id'; return query; },
      limit: () => query,
      maybeSingle: async () => ({ data: pool[0], error: null }),
      range: async (from, to) => {
        assert.equal(ordered, true);
        if (failingPage && table === 'participants' && from >= 900) {
          return { data: null, count: null, error: { message: 'Fixture later page unavailable' } };
        }
        // Model a server response limit smaller than the requested page.
        const matching = table === 'submissions' ? pool.filter(row => row.edition_slug === editionFilter && statuses.includes(row.status)) : pool;
        return { data: matching.slice(from, Math.min(to + 1, from + 180)), count: matching.length, error: null };
      },
      delete() { deleting = true; return query; },
      upsert(values, options) {
        assert.deepEqual(options, { onConflict: 'id', ignoreDuplicates: true });
        const inserted = values.filter(value => !pool.some(row => row.id === value.id));
        pool.push(...inserted);
        writes.push(...inserted.map(value => ['upsert', value]));
        return { select: async () => ({ data: inserted.map(row => ({ id: row.id })), error: null }) };
      },
      then(resolve) {
        if (deleting) writes.push(['delete']);
        return Promise.resolve({ data: pool.slice(0, 1000), count: null, error: null }).then(resolve);
      },
    };
    return query;
  } };
  return { rows, writes, service: new CredentialsService({ client, assertCanExecute() {} }, {
    getEventConfig: async () => ({ status: 'RESULTS_PUBLISHED' }),
    getCurrentConsent: async (email, slug) => {
      assert.ok(email === 'builder-1000@example.test' || (failingPage && email === 'builder-0@example.test'));
      assert.equal(slug, edition);
      return { event_processing: { granted: true, notice_version: NOTICE_VERSION, method: 'self' } };
    },
  }) };
}

test('three independent certificates can be issued to a winner past the database row cap', async () => {
  const { service, writes } = fixture();
  for (const scope of [
    { kind: 'participant' }, { kind: 'winner' }, { kind: 'special_award', teamId: 'team-1000', prizeId: 'special' },
  ]) {
    const preview = await service.previewCertificates(edition, scope);
    assert.equal(preview.recipients.length, 1);
    assert.equal(preview.recipients[0].status, 'eligible');
    assert.ok(!JSON.stringify(preview).includes('@example.test'));
    const result = await service.generateVerifiableCredentials(edition, scope, preview.digest, [preview.recipients[0].id], 'staff');
    assert.equal(result.issuedCount, 1);
    await assert.rejects(service.generateVerifiableCredentials(edition, scope, preview.digest, undefined, 'staff'), /preview changed/);
    const rerun = await service.previewCertificates(edition, scope);
    assert.equal(rerun.recipients[0].status, 'issued');
    assert.equal((await service.generateVerifiableCredentials(edition, scope, rerun.digest, undefined, 'staff')).issuedCount, 0);
  }
  assert.equal(writes.length, 3);
  assert.equal(new Set(writes.map(([, row]) => row.id)).size, 3);
  assert.deepEqual(writes.map(([, row]) => row.metadata.certificate_type), ['participant', 'winner', 'special_award']);
  assert.equal(writes[1][1].recipient_email, 'builder-1000@example.test');
  assert.match(writes[1][1].award_title, /Fixture award/);
  assert.match(writes[2][1].award_title, /Best Hardware/);
});

test('an unreadable final participant page stops issuance before any writes', async () => {
  const { service, writes } = fixture({ failingPage: true });
  await assert.rejects(service.previewCertificates(edition, { kind: 'participant' }), /Fixture later page unavailable/);
  assert.deepEqual(writes, []);
});

test('legacy verification stays valid and revocation affects only the selected certificate', async () => {
  const a = { edition_slug: edition, id: 'VAYU-OLD-P', role: 'participant', recipient_email: 'person@example.test', recipient_name: 'Original Name', metadata: {} };
  const b = { ...a, id: 'VAYU-NEW-W', role: 'winner', metadata: { certificate_type: 'winner', issued_by: 'private-staff-id' } };
  mockStorage.verifiableCredentials.push(a, b);
  try {
    const service = new CredentialsService({ client: null, assertCanExecute() {} }, {});
    assert.equal((await service.getVerifiableCredentialById(a.id)).valid, true);
    await service.updateCertificate(edition, a.id, 'correct', 'Corrected Name', 'admin');
    assert.equal((await service.getVerifiableCredentialById(a.id)).recipient_name, 'Corrected Name');
    await service.updateCertificate(edition, a.id, 'revoke', 'Revoked fixture for testing', 'admin');
    assert.equal(await service.getVerifiableCredentialById(a.id), null);
    assert.equal((await service.getVerifiableCredentialById(b.id)).recipient_name, 'Original Name');
    const visible = await service.getParticipantCredentials(a.recipient_email, edition);
    assert.deepEqual(visible.map(row => row.id), [b.id]);
    assert.ok(!JSON.stringify(visible).includes('private-staff-id'));
    assert.ok(!JSON.stringify(visible).includes(a.recipient_email));
  } finally {
    mockStorage.verifiableCredentials.splice(-2);
  }
});

test('participation requires the builder’s own check-in and the squad’s final project for this edition', async () => {
  const { service, rows, writes } = fixture();
  const scope = { kind: 'participant' };
  const builder = rows.participants.at(-1);
  const checkIn = builder.checked_in_at;
  const submission = rows.submissions[0];
  const preview = () => service.previewCertificates(edition, scope);

  builder.checked_in_at = null;
  assert.deepEqual((await preview()).recipients, []);
  assert.equal((await service.previewCertificates(edition, { kind: 'winner' })).recipients.length, 1);
  builder.checked_in_at = checkIn;

  submission.status = 'draft';
  assert.deepEqual((await preview()).recipients, []);
  submission.status = 'evaluated';
  submission.edition_slug = 'different-edition';
  assert.deepEqual((await preview()).recipients, []);
  submission.edition_slug = edition;
  const eligible = await preview();
  assert.equal(eligible.recipients[0].status, 'eligible');

  submission.status = 'draft';
  await assert.rejects(service.generateVerifiableCredentials(edition, scope, eligible.digest, undefined, 'staff'), /preview changed/);
  assert.deepEqual(writes, []);
  submission.status = 'submitted';
  const refreshed = await preview();
  assert.equal((await service.generateVerifiableCredentials(edition, scope, refreshed.digest, undefined, 'staff')).issuedCount, 1);

  builder.checked_in_at = null;
  submission.status = 'draft';
  assert.equal((await preview()).recipients[0].status, 'issued');
});
