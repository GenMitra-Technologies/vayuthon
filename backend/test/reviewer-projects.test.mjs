import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { reviewerRouter } from '../src/routes/reviewer.ts';
import { judgeRouter } from '../src/routes/judge.ts';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';
import { RegisterUserInputSchema } from '../src/types/index.ts';

const env = { ENVIRONMENT: 'test', USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true', EDITION_SLUG: 'reviewer-test' };

test('reviewer reads project artifacts only and edits only their summary', async () => {
  const db = new DatabaseService(env);
  const create = role => db.signUpUser({
    role, email: `${crypto.randomUUID()}@example.test`, password: 'fixture-pass123', fullName: 'Fixture Staff',
  });
  const [first, second, participant, judge, admin] = await Promise.all(['reviewer','reviewer','participant','judge','admin'].map(create));
  const app = new Hono();
  app.route('/api/reviewer', reviewerRouter);
  app.route('/api/judge', judgeRouter);
  const request = (actor, path, body, method = body ? 'PUT' : 'GET') => app.request('/api/' + path, {
    method, headers: { ...(actor ? { Authorization: `Bearer ${actor.session.access_token}` } : {}), 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }, env);
  const [team, pending, other, draft] = Array.from({ length: 4 }, (_, index) => ({
    id: crypto.randomUUID(), team_name: 'Fixture ' + index, problem_statement_title: 'Campus transport', solution_medium: 'software',
    edition_slug: index === 2 ? 'other' : env.EDITION_SLUG, status: index === 1 ? 'pending_payment' : 'confirmed',
    captain_email: 'captain@example.test', captain_phone: '0000000000',
  }));
  mockStorage.teams.push(team,pending,other,draft);
  mockStorage.submissions.push({
    team_id: team.id, edition_slug: env.EDITION_SLUG, title: 'Tracker', summary: 'Project scope', status: 'submitted',
    github_url: 'https://example.test/repo', evidence_url: 'https://example.test/evidence', private_feedback: 'Not part of the project',
  }, { team_id: draft.id, edition_slug: env.EDITION_SLUG, title: 'Draft', status: 'draft' });
  (mockStorage.projectDocumentationSubmissions ??= []).push({
    team_id: team.id, edition_slug: env.EDITION_SLUG, documentation_url: 'https://example.test/docs', status: 'submitted',
  });
  const detailPath = 'reviewer/projects/' + team.id;
  const notePath = detailPath + '/research';
  const draftSummary = { summary: 'Check analogous projects and ask about data.', revision: 0, problemStatement: 'Campus transport' };
  assert.equal((await request(null, 'reviewer/projects')).status, 401);
  for (const actor of [participant, judge, admin]) {
    assert.equal((await request(actor, detailPath)).status, 403);
    assert.equal((await request(actor, notePath, draftSummary)).status, 403);
  }
  assert.equal((await request(first, 'judge/teams')).status, 403);
  assert.equal((await request(first, 'judge/evaluate', {}, 'POST')).status, 403);
  assert.equal((await request(first, 'reviewer/projects/' + pending.id)).status, 404);
  assert.equal((await request(first, 'reviewer/projects/' + other.id)).status, 404);
  const list = await request(first, 'reviewer/projects');
  assert.equal(list.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual((await list.json()).projects.map(row => row.id), [team.id,draft.id]);
  const detail = await (await request(first, detailPath)).json();
  assert.equal(detail.project.captain_email, undefined);
  assert.equal(detail.submission.private_feedback, undefined);
  assert.equal(detail.submission.evidence_url, 'https://example.test/evidence');
  assert.equal(detail.documentation.documentation_url, 'https://example.test/docs');
  assert.equal((await (await request(first, 'reviewer/projects/' + draft.id)).json()).submission, null);

  assert.equal((await request(first, notePath, { ...draftSummary, reviewerId: second.user.id })).status, 400);
  assert.equal((await request(first, notePath, { ...draftSummary, summary: ' ' })).status, 400);
  assert.equal((await request(first, notePath, draftSummary)).status, 200);
  assert.equal((await request(first, notePath, draftSummary)).status, 409);
  assert.equal((await (await request(second, detailPath)).json()).note, null);
  assert.equal((await (await request(first, detailPath)).json()).note.revision, 1);
  team.problem_statement_title = 'Updated problem';
  assert.equal((await request(first, notePath, { ...draftSummary, revision: 1 })).status, 409);
  assert.equal((await request(first, notePath, { ...draftSummary, revision: 1, problemStatement: 'Updated problem' })).status, 200);

  assert.equal(await db.setStaffRoleGrant(participant.user.id, 'reviewer', true, admin.user.id), true);
  assert.equal((await request(participant, detailPath)).status, 200);
  assert.equal((await (await request(participant, detailPath)).json()).note, null);
  await db.setStaffRoleGrant(participant.user.id, 'reviewer', false, admin.user.id);
  assert.equal((await request(participant, detailPath)).status, 403);
});

test('public registration schema does not include Reviewer', () => {
  const result = RegisterUserInputSchema.safeParse({ role: 'reviewer' });
  assert.equal(result.success, false);
  assert.ok(result.error.issues.some(issue => issue.path[0] === 'role'));
});
