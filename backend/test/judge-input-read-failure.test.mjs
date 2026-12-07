import test from 'node:test';
import assert from 'node:assert/strict';
import { JudgingService } from '../src/services/database/judging.ts';

const teams = [{
  id: 'fixture-team', team_name: 'Fixture Team', problem_statement_title: 'Fixture Project',
  solution_medium: 'software', status: 'confirmed', domain_tags: ['software'],
  participants: [{ email: 'builder@example.test', college: 'Fixture College' }],
}];
const judges = [{
  id: 'fixture-judge', email: 'judge@example.test', full_name: 'Fixture Judge',
  organization: 'Independent University', expertise_domains: ['software'],
}];

function fixture({ failedTable, missingCheck, commonAffiliation = false } = {}) {
  const calls = [];
  const responses = { teams, profiles: commonAffiliation ? [{ ...judges[0], organization: 'Fixture College' }] : judges, team_staff_assignments: [] };
  const connection = {
    isLive: true, assertCanExecute() {},
    client: { from: table => {
      const payload = table === failedTable ? { data: null, error: {} } : { data: responses[table], error: null };
      const builder = {
        select: () => builder,
        eq: () => builder,
        in: () => builder,
        order: () => builder,
        gt: () => ({ limit: async () => ({ data: [], error: null }) }),
        limit: async () => payload,
        then: resolve => Promise.resolve(payload).then(resolve),
        maybeSingle: async () => missingCheck === table ? { data: null, error: {} } : {
          data: responses[table]?.[0] ?? null, error: null,
        },
      };
      return builder;
    } },
  };
  return { calls, service: new JudgingService(connection, {
    assignStaffToTeam: async (...args) => { calls.push(args); },
  }) };
}

test('auto-assignment does not write when required scheduling inputs cannot be read', async () => {
  for (const failedTable of ['teams', 'profiles', 'team_staff_assignments']) {
    const { service, calls } = fixture({ failedTable });
    await assert.rejects(service.autoAssignDomainJudges('fixture-event', {}, 'fixture-operator'), /load.*assign|verif.*assign/i);
    assert.equal(calls.length, 0);
  }
});

test('conflict checks distinguish unavailable inputs from a verified non-conflict', async () => {
  for (const missingCheck of ['profiles', 'teams']) {
    const { service } = fixture({ missingCheck });
    await assert.rejects(service.isJudgeConflictedWithSquad('fixture-judge', 'fixture-team'), /verif.*conflict|load.*conflict/i);
  }
  const { service } = fixture();
  assert.equal(await service.isJudgeConflictedWithSquad('fixture-judge', 'fixture-team'), false);
  assert.equal(await fixture({ commonAffiliation: true }).service.isJudgeConflictedWithSquad('fixture-judge', 'fixture-team'), true);
});
